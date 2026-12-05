const {
  DynamoDBClient, CreateTableCommand, DescribeTableCommand, PutItemCommand
} = require('@aws-sdk/client-dynamodb');
const {
  IAMClient, GetRoleCommand, CreateRoleCommand, AttachRolePolicyCommand, UpdateAssumeRolePolicyCommand
} = require('@aws-sdk/client-iam');
const {
  APIGatewayClient, GetRestApisCommand, CreateRestApiCommand, GetResourcesCommand,
  CreateResourceCommand, PutMethodCommand, PutIntegrationCommand,
  PutMethodResponseCommand, PutIntegrationResponseCommand, CreateDeploymentCommand
} = require('@aws-sdk/client-api-gateway');
const fs = require('fs');
const path = require('path');

const env = fs.readFileSync(path.resolve('.env'), 'utf8');
env.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) process.env[k] = v.join('=');
});

const region = process.env.AWS_REGION || 'ap-south-1';
const credentials = {
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
};

const ddb = new DynamoDBClient({ region, credentials });
const iam = new IAMClient({ region, credentials });
const apigw = new APIGatewayClient({ region, credentials });

const ROLE_NAME = 'dlc-apigw-ddb-role';
const API_NAME = 'dlc-ddb-api';

async function ensureRole() {
  const trustPolicy = {
    Version: '2012-10-17',
    Statement: [{
      Effect: 'Allow',
      Principal: { Service: 'apigateway.amazonaws.com' },
      Action: 'sts:AssumeRole'
    }]
  };

  try {
    const res = await iam.send(new GetRoleCommand({ RoleName: ROLE_NAME }));
    await iam.send(new UpdateAssumeRolePolicyCommand({
      RoleName: ROLE_NAME,
      PolicyDocument: JSON.stringify(trustPolicy)
    }));
    return res.Role.Arn;
  } catch {
    const res = await iam.send(new CreateRoleCommand({
      RoleName: ROLE_NAME,
      AssumeRolePolicyDocument: JSON.stringify(trustPolicy)
    }));
    await iam.send(new AttachRolePolicyCommand({
      RoleName: ROLE_NAME,
      PolicyArn: 'arn:aws:iam::aws:policy/AmazonDynamoDBFullAccess'
    }));
    console.log('Waiting 10s for IAM role propagation...');
    await new Promise(r => setTimeout(r, 10000));
    return res.Role.Arn;
  }
}

async function ensureAdminTable() {
  const tableName = 'lemon_admin_auth';
  try {
    await ddb.send(new DescribeTableCommand({ TableName: tableName }));
  } catch {
    await ddb.send(new CreateTableCommand({
      TableName: tableName,
      KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
      AttributeDefinitions: [{ AttributeName: 'id', AttributeType: 'S' }],
      BillingMode: 'PAY_PER_REQUEST'
    }));
    console.log('Waiting 8s for lemon_admin_auth table ACTIVE...');
    await new Promise(r => setTimeout(r, 8000));
  }
  const adminPhone = process.env.DLC_ADMIN_PHONE || '8141056486';
  const adminPass = process.env.DLC_ADMIN_PASSWORD || '12233122';
  await ddb.send(new PutItemCommand({
    TableName: tableName,
    Item: {
      id: { S: `${adminPhone}#${adminPass}` },
      role: { S: 'super_admin' }
    }
  }));
  console.log('✓ Seeded lemon_admin_auth');
}

async function addCorsOptions(restApiId, resourceId) {
  await apigw.send(new PutMethodCommand({
    restApiId, resourceId, httpMethod: 'OPTIONS', authorizationType: 'NONE'
  }));
  await apigw.send(new PutIntegrationCommand({
    restApiId, resourceId, httpMethod: 'OPTIONS', type: 'MOCK',
    requestTemplates: { 'application/json': '{"statusCode": 200}' }
  }));
  await apigw.send(new PutMethodResponseCommand({
    restApiId, resourceId, httpMethod: 'OPTIONS', statusCode: '200',
    responseParameters: {
      'method.response.header.Access-Control-Allow-Headers': true,
      'method.response.header.Access-Control-Allow-Methods': true,
      'method.response.header.Access-Control-Allow-Origin': true
    }
  }));
  await apigw.send(new PutIntegrationResponseCommand({
    restApiId, resourceId, httpMethod: 'OPTIONS', statusCode: '200',
    responseParameters: {
      'method.response.header.Access-Control-Allow-Headers': "'Content-Type,Authorization'",
      'method.response.header.Access-Control-Allow-Methods': "'GET,POST,OPTIONS'",
      'method.response.header.Access-Control-Allow-Origin': "'*'"
    }
  }));
}

async function addScanMethod(restApiId, resourceId, roleArn, tableName) {
  await apigw.send(new PutMethodCommand({
    restApiId, resourceId, httpMethod: 'GET', authorizationType: 'NONE'
  }));
  await apigw.send(new PutIntegrationCommand({
    restApiId, resourceId, httpMethod: 'GET',
    type: 'AWS',
    integrationHttpMethod: 'POST',
    uri: `arn:aws:apigateway:${region}:dynamodb:action/Scan`,
    credentials: roleArn,
    requestTemplates: {
      'application/json': JSON.stringify({ TableName: tableName })
    }
  }));
  await apigw.send(new PutMethodResponseCommand({
    restApiId, resourceId, httpMethod: 'GET', statusCode: '200',
    responseParameters: { 'method.response.header.Access-Control-Allow-Origin': true }
  }));
  await apigw.send(new PutIntegrationResponseCommand({
    restApiId, resourceId, httpMethod: 'GET', statusCode: '200',
    responseParameters: { 'method.response.header.Access-Control-Allow-Origin': "'*'" }
  }));
}

async function addPutItemMethod(restApiId, resourceId, roleArn, tableName) {
  await apigw.send(new PutMethodCommand({
    restApiId, resourceId, httpMethod: 'POST', authorizationType: 'NONE'
  }));
  // Store full JSON payload under `payload` attribute + `id` HASH key
  const reqTemplate = `{
  "TableName": "${tableName}",
  "Item": {
    "id": { "S": "$input.path('$.id')" },
    "payload": { "S": "$util.escapeJavaScript($input.body)" },
    "updatedAt": { "S": "$context.requestTime" }
  }
}`;
  await apigw.send(new PutIntegrationCommand({
    restApiId, resourceId, httpMethod: 'POST',
    type: 'AWS',
    integrationHttpMethod: 'POST',
    uri: `arn:aws:apigateway:${region}:dynamodb:action/PutItem`,
    credentials: roleArn,
    requestTemplates: { 'application/json': reqTemplate }
  }));
  await apigw.send(new PutMethodResponseCommand({
    restApiId, resourceId, httpMethod: 'POST', statusCode: '200',
    responseParameters: { 'method.response.header.Access-Control-Allow-Origin': true }
  }));
  await apigw.send(new PutIntegrationResponseCommand({
    restApiId, resourceId, httpMethod: 'POST', statusCode: '200',
    responseParameters: { 'method.response.header.Access-Control-Allow-Origin': "'*'" },
    responseTemplates: { 'application/json': '{"ok": true}' }
  }));
}

async function addAdminLoginMethod(restApiId, resourceId, roleArn) {
  try {
    await apigw.send(new PutMethodCommand({
      restApiId, resourceId, httpMethod: 'POST', authorizationType: 'NONE'
    }));
  } catch {}
  const reqTemplate = `{
  "TableName": "lemon_admin_auth",
  "Key": {
    "id": { "S": "$input.path('$.phone')#$input.path('$.password')" }
  }
}`;
  const respTemplate = `#set($foundId = $input.path('$.Item.id.S'))
#if($foundId != "")
{"ok": true, "role": "admin"}
#else
#set($context.responseOverride.status = 401)
{"ok": false, "error": "Invalid credentials"}
#end`;
  await apigw.send(new PutIntegrationCommand({
    restApiId, resourceId, httpMethod: 'POST',
    type: 'AWS',
    integrationHttpMethod: 'POST',
    uri: `arn:aws:apigateway:${region}:dynamodb:action/GetItem`,
    credentials: roleArn,
    requestTemplates: { 'application/json': reqTemplate }
  }));
  try {
    await apigw.send(new PutMethodResponseCommand({
      restApiId, resourceId, httpMethod: 'POST', statusCode: '200',
      responseParameters: { 'method.response.header.Access-Control-Allow-Origin': true }
    }));
  } catch {}
  await apigw.send(new PutIntegrationResponseCommand({
    restApiId, resourceId, httpMethod: 'POST', statusCode: '200',
    responseParameters: { 'method.response.header.Access-Control-Allow-Origin': "'*'" },
    responseTemplates: { 'application/json': respTemplate }
  }));
}

async function run() {
  console.log('🚀 Deploying Direct API Gateway -> DynamoDB Production Backend...');
  const roleArn = await ensureRole();
  await ensureAdminTable();

  const existingApis = await apigw.send(new GetRestApisCommand({}));
  let api = (existingApis.items || []).find(a => a.name === API_NAME);
  if (!api) {
    api = await apigw.send(new CreateRestApiCommand({
      name: API_NAME,
      description: 'Digital Labour Chowk Direct DynamoDB REST API'
    }));
  }
  const restApiId = api.id;
  console.log(`✓ REST API ID: ${restApiId}`);

  const resourcesRes = await apigw.send(new GetResourcesCommand({ restApiId }));
  const rootResource = resourcesRes.items.find(r => r.path === '/');

  const collections = [
    { pathPart: 'jobs', table: 'lemon_jobs' },
    { pathPart: 'workers', table: 'lemon_workers' },
    { pathPart: 'posters', table: 'lemon_posters' },
    { pathPart: 'referrals', table: 'lemon_referrals' },
    { pathPart: 'disputes', table: 'lemon_disputes' },
    { pathPart: 'deletion-requests', table: 'lemon_deletion_requests' }
  ];

  for (const col of collections) {
    let res = resourcesRes.items.find(r => r.pathPart === col.pathPart);
    if (!res) {
      res = await apigw.send(new CreateResourceCommand({
        restApiId, parentId: rootResource.id, pathPart: col.pathPart
      }));
      await addCorsOptions(restApiId, res.id);
      await addScanMethod(restApiId, res.id, roleArn, col.table);
      await addPutItemMethod(restApiId, res.id, roleArn, col.table);
      console.log(`✓ Configured /${col.pathPart} -> ${col.table}`);
    }
  }

  let adminRes = resourcesRes.items.find(r => r.pathPart === 'admin-login');
  if (!adminRes) {
    adminRes = await apigw.send(new CreateResourceCommand({
      restApiId, parentId: rootResource.id, pathPart: 'admin-login'
    }));
    await addCorsOptions(restApiId, adminRes.id);
  }
  await addAdminLoginMethod(restApiId, adminRes.id, roleArn);
  console.log('✓ Configured /admin-login -> lemon_admin_auth');

  await apigw.send(new CreateDeploymentCommand({
    restApiId,
    stageName: 'prod'
  }));

  const endpoint = `https://${restApiId}.execute-api.${region}.amazonaws.com/prod`;
  console.log(`\n🎉 LIVE PRODUCTION API ENDPOINT: ${endpoint}`);

  fs.writeFileSync(
    path.resolve('src/config/api.ts'),
    `export const CLOUD_API_URL = '${endpoint}';\n`,
    'utf8'
  );
  console.log('✓ Saved CLOUD_API_URL to src/config/api.ts');
}

run().catch(err => {
  console.error('Failed:', err);
  process.exit(1);
});
