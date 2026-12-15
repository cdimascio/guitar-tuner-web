# AWS infrastructure setup

This directory contains the AWS CDK stack for hosting the tuner. The stack is deployed to `us-east-1` by default. Use an AWS CLI profile for the intended account so commands do not accidentally run against another account.

## Choose and verify an AWS profile

List the profiles configured on this computer:

```sh
aws configure list-profiles
```

Check the actual account for a profile. Profile names are just local labels; verify the returned `Account` value before deploying:

```sh
aws sts get-caller-identity --profile cdimascio-aws
```

For this project, confirm that `Account` is `128514618271`. If you want to inspect another profile, replace `cdimascio-aws` with its name. If the profile uses IAM Identity Center and its login has expired, refresh it first:

```sh
aws sso login --profile cdimascio-aws
```

## Bootstrap and deploy

From this directory, install dependencies, bootstrap CDK for the account and region (once per account/region), and deploy the stack:

```sh
npm ci
AWS_PROFILE=cdimascio-aws npx cdk bootstrap aws://128514618271/us-east-1
AWS_PROFILE=cdimascio-aws npx cdk deploy
```

Review the CloudFormation changes shown by CDK and approve the deployment. The deployment outputs include the S3 bucket name, CloudFront distribution ID and domain name, AWS region, and GitHub deploy role ARN.

## Enable GitHub Actions deployment

In the repository, open **Settings → Secrets and variables → Actions → Variables** and add these repository variables using the matching CDK outputs:

| Repository variable | CDK output |
| --- | --- |
| `AWS_REGION` | `AwsRegion` |
| `AWS_ROLE_ARN` | `GitHubDeployRoleArn` |
| `SITE_BUCKET_NAME` | `SiteBucketName` |
| `CLOUDFRONT_DISTRIBUTION_ID` | `DistributionId` |

The workflow deploys on pushes and merges to `main`. You can also start it from **Actions → Deploy Stringline → Run workflow**. GitHub authenticates to AWS with OIDC, so do not add AWS access keys as GitHub secrets.

## Serving at ravello.rocks/tuner/

The tuner is built with Vite `base: '/tuner/'` and can be served from the
Ravello site's CloudFront distribution at `ravello.rocks/tuner/`:

1. Deploy the Ravello stack (`cdimascio/ravello` infra) with
   `-c tunerBucketName=<this stack's SiteBucketName output>`.
2. Deploy this stack with `-c ravelloDistributionArn=<Ravello DistributionArn output>`
   to grant that distribution OAC read access to this bucket.

Note: with `base: '/tuner/'`, `npm run dev` serves the app at
`http://localhost:5173/tuner/`.
