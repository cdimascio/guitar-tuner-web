# Stringline

A browser-based tuner for guitar, bass, ukulele, and mandolin. It uses the browser microphone, detects pitch locally, and can play a plucked reference tone for each string. Guitar presets include Standard, ½ step down, Drop D, Drop C, Open D, DADGAD, Open C (CGCGCE), and Open C (CGCEGC). Chromatic mode on any instrument shows the nearest note without string targets.

## Run locally

```sh
npm ci
npm run dev
```

Open the Vite URL printed in the terminal. Microphone access works on `localhost` and on HTTPS sites.

Create a production bundle with:

```sh
npm run build
```

## AWS hosting and automatic deploys

The site is static. The CDK stack in [`infra/`](infra/) creates a private S3 bucket, a CloudFront distribution with Origin Access Control, and a narrowly scoped GitHub Actions OIDC role. GitHub Actions publishes the built files to S3 and invalidates CloudFront after a push to `main` (including a merge to that branch). AWS credentials are short-lived OIDC credentials; no access keys are stored in GitHub.

### One-time AWS setup

You need Node.js 22 or newer, the AWS CLI, and an AWS profile that can create the CDK resources. From the repository root:

```sh
cd infra
npm ci
aws sts get-caller-identity
npx cdk bootstrap
npx cdk deploy
```

If you use a named AWS profile, set it first with `export AWS_PROFILE=your-profile`. `cdk bootstrap` is a one-time setup per AWS account and region. The deploy command prints the outputs needed by GitHub Actions. If the account already has a GitHub OIDC provider, pass its ARN when deploying:

```sh
npx cdk deploy -c githubOidcProviderArn=arn:aws:iam::ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com
```

### GitHub repository variables

In **Settings → Secrets and variables → Actions → Variables**, add these repository variables from the CDK outputs:

| Variable | CDK output |
| --- | --- |
| `AWS_REGION` | `AwsRegion` |
| `AWS_ROLE_ARN` | `GitHubDeployRoleArn` |
| `SITE_BUCKET_NAME` | `SiteBucketName` |
| `CLOUDFRONT_DISTRIBUTION_ID` | `DistributionId` |

No AWS secrets or long-lived credentials are needed. The IAM trust policy is restricted to this repository and the `main` branch. Push or merge to `main` to publish. The default CloudFront domain is included in the `DistributionDomainName` output; a custom domain and DNS can be added later.

## Hosting cost

The site has no server or database. At modest traffic, estimate **about $0–$1/month for hosting**, excluding a domain. CloudFront currently includes 1 TB of transfer and 10 million HTTP/HTTPS requests per month; S3 storage for this small bundle should be only a few cents or less. The allowance is shared with other CloudFront use in the account, and usage above it is billed at current rates. A Route 53 hosted zone is optional and currently costs $0.50/month, plus domain registration if you buy a domain. See the live [CloudFront pricing](https://aws.amazon.com/cloudfront/pricing/), [S3 pricing](https://aws.amazon.com/s3/pricing/), and [Route 53 pricing](https://aws.amazon.com/route53/pricing/) pages before launch.

## License

The source is publicly visible, but this project is proprietary and is not open source. See [`LICENSE`](LICENSE). Public visibility does not grant permission to use, modify, or redistribute it.
