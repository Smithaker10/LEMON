const { DynamoDBClient, CreateTableCommand, DescribeTableCommand } = require('@aws-sdk/client-dynamodb');
const { IAMClient, GetRoleCommand, CreateRoleCommand, PutRolePolicyCommand, AttachRolePolicyCommand } = require('@aws-sdk/client-iam');
const {
  LambdaClient, GetFunctionCommand, CreateFunctionCommand,
  UpdateFunctionCodeCommand, UpdateFunctionConfigurationCommand, AddPermissionCommand
} = require('@aws-sdk/client-lambda');
const {
  ApiGatewayV2Client, GetApisCommand, CreateApiCommand,
  CreateIntegrationCommand, CreateRouteCommand, CreateStageCommand
} = require('@aws-sdk/client-apigatewayv2');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Load .env if present
const envPath = path.resolve('.env');
if (fs.existsSync(envPath)) {
  const env = fs.readFileSync(envPath, 'utf8');
  env.split('\n').forEach(line => {
    const [k, ...v] = line.trim().split('=');
    if (k && v.length) process.env[k] = v.join('=');
  });
}

const region = process.env.AWS_REGION || 'ap-south-1';
const clientConfig =
  process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
    ? {
        region,
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
        }
      }
    : { region };

const ddb = new DynamoDBClient(clientConfig);
const iam = new IAMClient(clientConfig);
const lambda = new LambdaClient(clientConfig);
const apigw = new ApiGatewayV2Client(clientConfig);

const ROLE_NAME = 'dlc-lambda-exec-role';
const FUNC_NAME = 'dlc-api-prod';
const API_NAME = 'dlc-http-api';

async function ensureTable(tableName) {
  try {
    await ddb.send(new DescribeTableCommand({ TableName: tableName }));
    console.log(`✓ DynamoDB table exists: ${tableName}`);
  } catch {
    console.log(`Creating DynamoDB table: ${tableName}...`);
    await ddb.send(new CreateTableCommand({
      TableName: tableName,
      KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
      AttributeDefinitions: [{ AttributeName: 'id', AttributeType: 'S' }],
      BillingMode: 'PAY_PER_REQUEST'
    }));
    console.log(`✓ Created DynamoDB table: ${tableName}`);
  }
}

async function ensureRole() {
  let roleArn;
  try {
    const res = await iam.send(new GetRoleCommand({ RoleName: ROLE_NAME }));
    console.log(`✓ IAM Role exists: ${res.Role.Arn}`);
    roleArn = res.Role.Arn;
  } catch {
    console.log(`Creating IAM Role: ${ROLE_NAME}...`);
    const assumePolicy = {
      Version: '2012-10-17',
      Statement: [{
        Effect: 'Allow',
        Principal: { Service: 'lambda.amazonaws.com' },
        Action: 'sts:AssumeRole'
      }]
    };
    const res = await iam.send(new CreateRoleCommand({
      RoleName: ROLE_NAME,
      AssumeRolePolicyDocument: JSON.stringify(assumePolicy)
    }));
    await iam.send(new AttachRolePolicyCommand({
      RoleName: ROLE_NAME,
      PolicyArn: 'arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole'
    }));
    roleArn = res.Role.Arn;
    console.log('Waiting 10s for IAM role propagation...');
    await new Promise(r => setTimeout(r, 10000));
  }

  const mediaBucket = process.env.MEDIA_BUCKET || 'lemon-app-mx3g9hk5';
  const leastPrivilegePolicy = {
    Version: '2012-10-17',
    Statement: [
      {
        Sid: 'LemonDynamoDbLeastPrivilege',
        Effect: 'Allow',
        Action: [
          'dynamodb:Scan',
          'dynamodb:GetItem',
          'dynamodb:PutItem',
          'dynamodb:UpdateItem',
          'dynamodb:DeleteItem'
        ],
        Resource: `arn:aws:dynamodb:${region}:*:table/lemon_*`
      },
      {
        Sid: 'LemonMediaBucketObjects',
        Effect: 'Allow',
        Action: ['s3:PutObject', 's3:GetObject'],
        Resource: `arn:aws:s3:::${mediaBucket}/*`
      },
      {
        Sid: 'LemonSmsOtpPublish',
        Effect: 'Allow',
        Action: ['sns:Publish'],
        Resource: '*',
        Condition: {
          StringEquals: { 'aws:RequestedRegion': region }
        }
      }
    ]
  };
  await iam.send(new PutRolePolicyCommand({
    RoleName: ROLE_NAME,
    PolicyName: 'dlc-lambda-least-privilege',
    PolicyDocument: JSON.stringify(leastPrivilegePolicy)
  }));
  return roleArn;
}

async function deploy() {
  console.log('🚀 Deploying Digital Labour Chowk AWS Backend...');
  await ensureTable('lemon_referrals');
  await ensureTable('lemon_deletion_requests');
  await ensureTable('lemon_payments');
  await ensureTable('lemon_otps');

  const roleArn = await ensureRole();

  // Zip backend/index.mjs
  const zipPath = path.resolve('backend/lambda.zip');
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  execSync(
    `powershell -NoProfile -Command "Compress-Archive -Path 'backend\\index.mjs' -DestinationPath 'backend\\lambda.zip' -Force"`,
    { stdio: 'inherit' }
  );
  const zipBuffer = fs.readFileSync(zipPath);

  const envVars = {
    Variables: {
      MEDIA_BUCKET: process.env.MEDIA_BUCKET || 'lemon-app-mx3g9hk5',
      ...(process.env.DLC_ADMIN_PHONE ? { ADMIN_PHONE: process.env.DLC_ADMIN_PHONE } : {}),
      ...(process.env.DLC_ADMIN_PASSWORD ? { ADMIN_PASSWORD: process.env.DLC_ADMIN_PASSWORD } : {})
    }
  };

  let functionArn = '';
  try {
    const existing = await lambda.send(new GetFunctionCommand({ FunctionName: FUNC_NAME }));
    functionArn = existing.Configuration.FunctionArn;
    console.log('Updating existing Lambda code & config...');
    await lambda.send(new UpdateFunctionCodeCommand({
      FunctionName: FUNC_NAME,
      ZipFile: zipBuffer
    }));
    await new Promise(r => setTimeout(r, 2000));
    await lambda.send(new UpdateFunctionConfigurationCommand({
      FunctionName: FUNC_NAME,
      Environment: envVars,
      Timeout: 15,
      MemorySize: 256
    }));
  } catch {
    console.log('Creating new Lambda function...');
    const created = await lambda.send(new CreateFunctionCommand({
      FunctionName: FUNC_NAME,
      Runtime: 'nodejs20.x',
      Role: roleArn,
      Handler: 'index.handler',
      Code: { ZipFile: zipBuffer },
      Timeout: 15,
      MemorySize: 256,
      Environment: envVars
    }));
    functionArn = created.FunctionArn;
  }
  console.log(`✓ Lambda ready: ${functionArn}`);

  // Ensure API Gateway v2 HTTP API
  const apisRes = await apigw.send(new GetApisCommand({}));
  let api = (apisRes.Items || []).find(a => a.Name === API_NAME);
  if (!api) {
    console.log('Creating API Gateway v2 HTTP API...');
    api = await apigw.send(new CreateApiCommand({
      Name: API_NAME,
      ProtocolType: 'HTTP',
      CorsConfiguration: {
        AllowOrigins: (process.env.ALLOWED_ORIGINS || 'https://smithaker10.github.io,https://localhost,capacitor://localhost,http://localhost:5173').split(','),
        AllowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
        AllowHeaders: ['Content-Type', 'Authorization', 'X-Payment-Secret']
      }
    }));
    const integration = await apigw.send(new CreateIntegrationCommand({
      ApiId: api.ApiId,
      IntegrationType: 'AWS_PROXY',
      IntegrationUri: functionArn,
      PayloadFormatVersion: '2.0'
    }));
    await apigw.send(new CreateRouteCommand({
      ApiId: api.ApiId,
      RouteKey: '$default',
      Target: `integrations/${integration.IntegrationId}`
    }));
    await apigw.send(new CreateStageCommand({
      ApiId: api.ApiId,
      StageName: '$default',
      AutoDeploy: true
    }));
    try {
      await lambda.send(new AddPermissionCommand({
        FunctionName: FUNC_NAME,
        StatementId: `apigw-invoke-${Date.now()}`,
        Action: 'lambda:InvokeFunction',
        Principal: 'apigateway.amazonaws.com',
        SourceArn: `arn:aws:execute-api:${region}:*:${api.ApiId}/*`
      }));
    } catch (e) {
      console.log('Permission note:', e.message);
    }
  }

  const endpoint = api.ApiEndpoint || `https://${api.ApiId}.execute-api.${region}.amazonaws.com`;
  console.log(`\n🎉 LIVE API GATEWAY ENDPOINT: ${endpoint}`);

  // Write src/config/api.ts preserving CLOUD_API_URL and adding LAMBDA_API_URL
  const apiPath = path.resolve('src/config/api.ts');
  let existingApi = '';
  try { existingApi = fs.readFileSync(apiPath, 'utf8'); } catch {}
  const cloudMatch = existingApi.match(/export const CLOUD_API_URL\s*=\s*['"][^'"]+['"];?/);
  const cloudLine = cloudMatch ? cloudMatch[0] : `export const CLOUD_API_URL = '${endpoint}';`;
  fs.writeFileSync(
    apiPath,
    `${cloudLine}\nexport const LAMBDA_API_URL = '${endpoint}';\n`,
    'utf8'
  );
  console.log('✓ Saved LAMBDA_API_URL to src/config/api.ts');
}

deploy().catch(err => {
  console.error('Backend deployment failed:', err);
  process.exit(1);
});
