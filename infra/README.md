# AWS infrastructure setup

This directory contains the AWS CDK stack for the tuner's private S3 bucket and GitHub deployment role. The Ravello CDK stack owns the single CloudFront distribution for both sites. The tuner stack grants that distribution read access and limits GitHub invalidations to its ID. The stack deploys to `us-east-1` by default. Use an AWS CLI profile for the intended account.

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
```

Deploy the stack with the shared Ravello distribution ID (the output from `RavelloSiteStack`):

```sh
AWS_PROFILE=cdimascio-aws npx cdk deploy -c sharedDistributionId=E2HTX9R3RSTH53
```

This removes the tuner's former CloudFront distribution and keeps its private bucket and GitHub deployment role. The existing bucket is retained by its removal policy.

## Enable GitHub Actions deployment

In the repository, open **Settings → Secrets and variables → Actions → Variables** and add these repository variables using the matching CDK outputs:

| Repository variable | CDK output |
| --- | --- |
| `AWS_REGION` | `AwsRegion` |
| `AWS_ROLE_ARN` | `GitHubDeployRoleArn` |
| `SITE_BUCKET_NAME` | `SiteBucketName` |
| `CLOUDFRONT_DISTRIBUTION_ID` | The `DistributionId` output from `RavelloSiteStack` |

The workflow deploys on pushes and merges to `main`. You can also start it from **Actions → Deploy Stringline → Run workflow**. GitHub authenticates to AWS with OIDC, so do not add AWS access keys as GitHub secrets.

## Serving at ravello.rocks/tuner/

The tuner is built with Vite `base: '/tuner/'`. The Ravello stack routes `/tuner` and `/tuner/*` to this bucket. The tuner stack grants the Ravello distribution read access and invalidation permission. With this base path, `npm run dev` serves the app at `http://localhost:5173/tuner/`.
