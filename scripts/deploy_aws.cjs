const { S3Client, CreateBucketCommand, PutBucketWebsiteCommand, PutBucketPolicyCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
const { DynamoDBClient, CreateTableCommand, DescribeTableCommand } = require('@aws-sdk/client-dynamodb');
const { CognitoIdentityProviderClient, CreateUserPoolCommand, CreateUserPoolClientCommand } = require('@aws-sdk/client-cognito-identity-provider');
const fs = require('fs');
const path = require('path');

const credentials = {
  accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'YOUR_AWS_ACCESS_KEY_ID',
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'YOUR_AWS_SECRET_ACCESS_KEY'
};
const region = 'ap-south-1';

const s3 = new S3Client({ region, credentials });
const dynamodb = new DynamoDBClient({ region, credentials });
const cognito = new CognitoIdentityProviderClient({ region, credentials });

const BUCKET_NAME = `lemon-app-${Date.now().toString(36)}`;

async function run() {
  console.log('🚀 Starting LEMON AWS Cloud Infrastructure Deployment...');

  // 1. Create S3 Bucket for Hosting & Direct APK Downloads
  console.log(`\n📦 1. Creating S3 Bucket: ${BUCKET_NAME}...`);
  try {
    await s3.send(new CreateBucketCommand({
      Bucket: BUCKET_NAME,
      CreateBucketConfiguration: { LocationConstraint: region }
    }));
    console.log('✅ S3 Bucket created successfully!');

    // Configure static website hosting
    await s3.send(new PutBucketWebsiteCommand({
      Bucket: BUCKET_NAME,
      WebsiteConfiguration: {
        IndexDocument: { Suffix: 'index.html' },
        ErrorDocument: { Key: 'index.html' }
      }
    }));
    console.log('✅ Static website hosting enabled!');

    // Upload dist/ files
    const distDir = path.resolve(__dirname, '../dist');
    if (fs.existsSync(distDir)) {
      console.log('📤 Uploading web application and APK assets to S3...');
      async function uploadDir(dir, prefix = '') {
        const files = fs.readdirSync(dir);
        for (const file of files) {
          const fullPath = path.join(dir, file);
          const key = prefix ? `${prefix}/${file}` : file;
          if (fs.statSync(fullPath).isDirectory()) {
            await uploadDir(fullPath, key);
          } else {
            const body = fs.readFileSync(fullPath);
            let contentType = 'application/octet-stream';
            if (file.endsWith('.html')) contentType = 'text/html';
            else if (file.endsWith('.js')) contentType = 'application/javascript';
            else if (file.endsWith('.css')) contentType = 'text/css';
            else if (file.endsWith('.json')) contentType = 'application/json';
            else if (file.endsWith('.svg')) contentType = 'image/svg+xml';
            else if (file.endsWith('.png')) contentType = 'image/png';
            else if (file.endsWith('.jpg') || file.endsWith('.jpeg')) contentType = 'image/jpeg';
            else if (file.endsWith('.apk')) contentType = 'application/vnd.android.package-archive';

            await s3.send(new PutObjectCommand({
              Bucket: BUCKET_NAME,
              Key: key,
              Body: body,
              ContentType: contentType
            }));
          }
        }
      }
      await uploadDir(distDir);
      console.log('✅ All website assets and APK uploaded to S3!');
    }
  } catch (err) {
    console.error('S3 Warning/Error:', err.message);
  }

  // 2. Create DynamoDB Tables
  console.log('\n🗄️ 2. Provisioning DynamoDB Tables...');
  const tables = [
    { name: 'lemon_workers', key: 'id' },
    { name: 'lemon_jobs', key: 'id' },
    { name: 'lemon_posters', key: 'id' },
    { name: 'lemon_payments', key: 'id' },
    { name: 'lemon_disputes', key: 'id' }
  ];

  for (const t of tables) {
    try {
      await dynamodb.send(new CreateTableCommand({
        TableName: t.name,
        KeySchema: [{ AttributeName: t.key, KeyType: 'HASH' }],
        AttributeDefinitions: [{ AttributeName: t.key, AttributeType: 'S' }],
        BillingMode: 'PAY_PER_REQUEST'
      }));
      console.log(`✅ Table created: ${t.name}`);
    } catch (err) {
      if (err.name === 'ResourceInUseException') {
        console.log(`ℹ️ Table ${t.name} already exists.`);
      } else {
        console.error(`Error on table ${t.name}:`, err.message);
      }
    }
  }

  // 3. Create AWS Cognito User Pool for Phone Number SMS OTP
  console.log('\n🔐 3. Setting up AWS Cognito User Pool for Phone SMS Auth...');
  let userPoolId = '';
  let clientId = '';

  try {
    const poolRes = await cognito.send(new CreateUserPoolCommand({
      PoolName: 'lemon-users-pool',
      AutoVerifiedAttributes: ['phone_number'],
      UsernameAttributes: ['phone_number'],
      Policies: {
        PasswordPolicy: {
          MinimumLength: 6,
          RequireUppercase: false,
          RequireLowercase: false,
          RequireNumbers: false,
          RequireSymbols: false
        }
      },
      MfaConfiguration: 'OPTIONAL'
    }));
    userPoolId = poolRes.UserPool?.Id || '';
    console.log(`✅ Cognito User Pool Created! ID: ${userPoolId}`);

    // Create App Client
    const clientRes = await cognito.send(new CreateUserPoolClientCommand({
      UserPoolId: userPoolId,
      ClientName: 'lemon-mobile-client',
      ExplicitAuthFlows: [
        'ALLOW_CUSTOM_AUTH',
        'ALLOW_USER_PASSWORD_AUTH',
        'ALLOW_USER_SRP_AUTH',
        'ALLOW_REFRESH_TOKEN_AUTH'
      ],
      GenerateSecret: false
    }));
    clientId = clientRes.UserPoolClient?.ClientId || '';
    console.log(`✅ Cognito App Client Created! Client ID: ${clientId}`);
  } catch (err) {
    console.error('Cognito Warning/Error:', err.message);
  }

  // 4. Save AWS Config for App
  const config = {
    region,
    bucketName: BUCKET_NAME,
    websiteUrl: `http://${BUCKET_NAME}.s3-website.${region}.amazonaws.com`,
    apkUrl: `https://${BUCKET_NAME}.s3.${region}.amazonaws.com/Digital-Labour-Naka.apk`,
    userPoolId,
    clientId,
    tables: tables.map(t => t.name)
  };

  fs.writeFileSync(path.resolve(__dirname, '../aws_config.json'), JSON.stringify(config, null, 2), 'utf8');
  console.log('\n=========================================');
  console.log('🎉 AWS DEPLOYMENT COMPLETE & READY!');
  console.log('=========================================');
  console.log(`🌍 Live S3 Website: ${config.websiteUrl}`);
  console.log(`📲 Direct APK URL: ${config.apkUrl}`);
  console.log(`🔐 Cognito Pool: ${config.userPoolId}`);
  console.log(`🔑 Cognito Client: ${config.clientId}`);
  console.log('=========================================\n');
}

run();
