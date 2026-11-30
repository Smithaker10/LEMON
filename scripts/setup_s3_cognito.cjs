const { 
  S3Client, 
  PutPublicAccessBlockCommand, 
  PutBucketPolicyCommand,
  DeletePublicAccessBlockCommand 
} = require('@aws-sdk/client-s3');
const { 
  CognitoIdentityProviderClient, 
  CreateUserPoolCommand, 
  CreateUserPoolClientCommand 
} = require('@aws-sdk/client-cognito-identity-provider');
const fs = require('fs');
const path = require('path');

const credentials = {
  accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'YOUR_AWS_ACCESS_KEY_ID',
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'YOUR_AWS_SECRET_ACCESS_KEY'
};
const region = 'ap-south-1';
const BUCKET_NAME = 'lemon-app-mx3g9hk5';

const s3 = new S3Client({ region, credentials });
const cognito = new CognitoIdentityProviderClient({ region, credentials });

async function fixS3AndCognito() {
  console.log('🔧 Configuring S3 Public Read & Cognito...');

  // 1. Remove S3 Block Public Access
  try {
    await s3.send(new PutPublicAccessBlockCommand({
      Bucket: BUCKET_NAME,
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: false,
        IgnorePublicAcls: false,
        BlockPublicPolicy: false,
        RestrictPublicBuckets: false
      }
    }));
    console.log('✅ S3 Public Access Block Disabled!');

    // 2. Put Public Read Bucket Policy
    const policy = {
      Version: '2012-10-17',
      Statement: [
        {
          Sid: 'PublicReadGetObject',
          Effect: 'Allow',
          Principal: '*',
          Action: 's3:GetObject',
          Resource: `arn:aws:s3:::${BUCKET_NAME}/*`
        }
      ]
    };

    await s3.send(new PutBucketPolicyCommand({
      Bucket: BUCKET_NAME,
      Policy: JSON.stringify(policy)
    }));
    console.log('✅ S3 Public Read Policy Attached! Anyone can now open the site and download lemon.apk!');
  } catch (err) {
    console.error('S3 Policy Error:', err.message);
  }

  // 3. Create Cognito User Pool
  try {
    const poolRes = await cognito.send(new CreateUserPoolCommand({
      PoolName: 'lemon-users-pool',
      UsernameAttributes: ['phone_number'],
      Policies: {
        PasswordPolicy: {
          MinimumLength: 6,
          RequireUppercase: false,
          RequireLowercase: false,
          RequireNumbers: false,
          RequireSymbols: false
        }
      }
    }));

    const userPoolId = poolRes.UserPool?.Id || '';
    console.log('✅ Cognito User Pool Created! ID:', userPoolId);

    const clientRes = await cognito.send(new CreateUserPoolClientCommand({
      UserPoolId: userPoolId,
      ClientName: 'lemon-app-client',
      GenerateSecret: false,
      ExplicitAuthFlows: [
        'ALLOW_USER_PASSWORD_AUTH',
        'ALLOW_REFRESH_TOKEN_AUTH',
        'ALLOW_CUSTOM_AUTH'
      ]
    }));

    const clientId = clientRes.UserPoolClient?.ClientId || '';
    console.log('✅ Cognito Client Created! ID:', clientId);

    // Update aws_config.json
    const configPath = path.resolve(__dirname, '../aws_config.json');
    const existing = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    existing.userPoolId = userPoolId;
    existing.clientId = clientId;
    fs.writeFileSync(configPath, JSON.stringify(existing, null, 2), 'utf8');
    console.log('✅ Updated aws_config.json!');
  } catch (err) {
    console.error('Cognito Pool Creation Error:', err.message);
  }
}

fixS3AndCognito();
