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

## Enabling offline startup on an existing tuner deployment

For a Ravello checkout that already routes the tuning library, use only `infra/ravello-pwa.patch` from this repo. Apply it in Ravello with `git apply ../guitar-tuner-webapp/infra/ravello-pwa.patch`. Review and deploy RavelloSiteStack before publishing the tuner. The full routing patch below includes the same change for fresh setups.

After publishing, check that `/tuner/sw.js` and `/tuner/manifest.webmanifest` serve JavaScript and manifest JSON respectively, and all three PNG icons resolve. Check the menu for “Ready offline” and reopen a guide in airplane mode.

## Publishing the tuning library after approval

The matching Ravello changes are in `infra/ravello-routing.patch`. They apply to Ravello main at `6c81b35` and leave the photography redesign alone. The artist and tuner GitHub Actions publish on pushes to their respective main branches. Neither workflow deploys CDK.

1. Use a clean Ravello checkout. Check and apply the patch there with `git apply --check /path/to/guitar-tuner-webapp/infra/ravello-routing.patch` and then `git apply /path/to/guitar-tuner-webapp/infra/ravello-routing.patch`. Review the CloudFormation diff for **RavelloSiteStack** using the existing hosted zone, tuner bucket and GitHub OIDC provider context from Ravello's infrastructure README. Deploy just that stack and wait for the viewer request function to propagate. Keep the existing 403/404 mappings and the private tuner origin. No Stringline CDK update is needed.
2. Publish the tested tuner build through its workflow. Hashed assets upload first. The mutable documents and sitemap use revalidation, and the root index uploads just before the service worker. Previous hashed assets remain available to clients with older HTML. Periodically retire unreferenced bundles once older pages are out of circulation.
3. After invalidation, check that `/tuner` and `/tuner/cgcegc/index.html` redirect once to their trailing-slash URLs, including with query parameters. Check every URL in `/tuner/sitemap.xml` against its canonical and content. Check `/tuner/unknown/`, `/tuner/unknown` and a missing asset for HTTP 404. Verify the artist site, blog and tuner privacy page still resolve.
4. Publish Ravello's updated `public/robots.txt` via its site workflow so crawlers discover the live tuner sitemap. Keep both existing sitemap entries.

The tests execute the CloudFront function in the patch and check the dev and preview middleware against every page. When adding a guide, update the function list in Ravello and refresh this patch to keep these checks representative. A new guide cannot go live until its route is enabled in the shared distribution.
