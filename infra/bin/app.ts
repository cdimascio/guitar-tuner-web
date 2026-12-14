#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { StringlineSiteStack } from '../lib/stringline-site-stack';

const app = new cdk.App();
new StringlineSiteStack(app, 'StringlineSiteStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION || 'us-east-1',
  },
  description: 'Static Stringline tuner hosting and restricted GitHub Actions deployment role',
});
