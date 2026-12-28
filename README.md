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

## Install and use offline

Open Stringline online and look for **Ready offline** in the tuner menu. In iPhone Safari choose **Share → Add to Home Screen**. In Android Chrome choose **Add to Home screen → Install**. Open the installed app once online and check the menu there too, since it may have separate storage. Installation is optional for offline use in the browser.

The production build saves all tuning guides, local audio code and app assets together. Offline, system fonts can replace the web fonts. Clearing site data or browser storage eviction can remove the download. Reopen online to restore it. Updates activate after all old tuner windows close.

Test with `npm run build` and `npm run preview` on localhost. The dev server skips registration. See [production routing](infra/README.md#enabling-offline-startup-on-an-existing-tuner-deployment) before publishing.

## Tuning library

Run `npm test`, then `npm run build` and `npm run preview -- --port 4173`. Open [Stringline](http://localhost:4173/tuner/) or [the CGCEGC guide](http://localhost:4173/tuner/cgcegc/). Local previews keep sharing on the preview origin and skip GA4.

The home page starts with Standard guitar at A4 = 440 Hz. The home lesson introduces standard tuning and links to the full guide. Saved settings take priority over defaults. A guide URL overrides the active preset. Chromatic works across instruments and retains the current instrument. Shared links select the preset only, leaving the recipient’s calibration and theme intact.

- Keep pitches and ordering in `src/tuning.js`. Add route mappings in `src/pages.js`, lessons in `src/guides.js` and independent fixtures in `test/music.test.js`. Chord positions run from string six to one.
- The native selector and ordinary links use one history controller. The audio hook keeps the same stream across presets and swaps analysis nodes only when buffer requirements change. Reference tones use local oscillators and suspend measurement during playback.
- The prerender step renders the same React tree for each route, writes the sitemap, validates unique metadata and checks links, frequencies and advertising exclusions. The shared distribution also needs the route list in the [companion patch](infra/ravello-routing.patch). See [deployment order](infra/README.md#publishing-the-tuning-library-after-approval).
- GA4 counts starts, preset choices, reference playback, sharing and calibration changes. Completion fires once per listening session when every preset pitch independently holds within ±2 cents for at least 350 ms across three or more consecutive confident readings. A preset or calibration change clears partial progress. Chromatic, stale readings and reference playback do not qualify. This indicates target coverage and cannot verify both strings of a mandolin course.

### Before any future monetization

Keep the tuner ad-free through review. If approved later, evaluate a single responsive in-flow placement only on a substantial article. On CGCEGC the break after “Getting definition from a low acoustic C” and before “Finding a vocal key with a capo” has prose on both sides. Keep the entire tuning interface, reference table, chord diagrams, navigation, permission messages and error pages clear of ads. Reserve space only when implementing that future placement and check phone layouts for accidental taps and shifts.

Review the entire domain, including existing blog ad placements, empty states and historical content, against [publisher content policies](https://support.google.com/publisherpolicies/answer/11112688), [placement guidance](https://support.google.com/adsense/answer/1346295) and [people-first search guidance](https://developers.google.com/search/docs/fundamentals/creating-helpful-content). New guides alone cannot guarantee approval. Verify deployed status codes, rendered content, canonical URLs and discovery before requesting another review.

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
