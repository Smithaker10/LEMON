const { SNSClient, PublishCommand, CreateSMSSandboxPhoneNumberCommand } = require('@aws-sdk/client-sns');
const fs = require('fs');
const path = require('path');

const env = fs.readFileSync(path.resolve('.env'), 'utf8');
const creds = {};
env.split('\n').forEach(line => {
  const [k, ...v] = line.trim().split('=');
  if (k && v.length) creds[k] = v.join('=');
});

const sns = new SNSClient({
  region: creds.AWS_REGION || 'ap-south-1',
  credentials: {
    accessKeyId: creds.AWS_ACCESS_KEY_ID,
    secretAccessKey: creds.AWS_SECRET_ACCESS_KEY
  }
});

async function sendSMS(phone, message) {
  const e164 = phone.startsWith('+') ? phone : `+91${phone.replace(/\D/g, '')}`;
  console.log(`Sending SMS to ${e164}...`);
  try {
    const res = await sns.send(new PublishCommand({
      PhoneNumber: e164,
      Message: message,
      MessageAttributes: {
        'AWS.SNS.SMS.SMSType': {
          DataType: 'String',
          StringValue: 'Transactional'
        }
      }
    }));
    console.log('Publish result:', res);
    return res;
  } catch (err) {
    console.error('Error sending SMS:', err.message);
    throw err;
  }
}

// Check command line arg
const targetPhone = process.argv[2];
if (targetPhone) {
  sendSMS(targetPhone, `Your LEMON verification code is: 482910. Valid for 5 minutes.`)
    .catch(console.error);
} else {
  console.log('Usage: node scripts/send_test_sms.cjs <phone_number>');
}
