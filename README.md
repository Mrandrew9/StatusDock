# StatusDock

A Chrome Manifest V3 toolbar popup for checking vendor-reported service health.

## Try it
1. Unzip the project. Open chrome://extensions in desktop Chrome.
2. Enable Developer mode, choose Load unpacked and select the extension folder containing manifest.json.
3. Pin StatusDock and open it. Slack is included. Add www.githubstatus.com and allow access to that host. Click a service name for the original page. Use × to remove it.

## Monitoring in v0.2.3
Each service draws a fresh random delay of 0–5 minutes after each check. Healthy services refresh after 60–65 minutes. Issues, maintenance and unknown results retry after 30–35 minutes. A confirmed recovery restores the longer interval. Chrome can delay checks during sleep.

Opening the popup reuses results until due. With auto-check on, first checks, overdue checks on startup and checks missed by more than one minute are spread over a random 30 seconds to 5 minutes per service and installation. The popup shows Scheduled until the check runs. **Refresh** preserves pending slots and reuses results less than one minute old. With auto-check off, manual checks run without startup delay. After HTTP 429, automatic and manual checks respect the provider’s Retry-After deadline (30 minutes if absent or invalid). Both manual and automatic retries respect the randomized deadline. Automatic retries apply jitter after the later of the usual interval and that deadline.

Disable **Auto-check** for manual use and to clear the badge. The popup follows your system light or dark theme. Service initials are generated locally.

The toolbar count includes services reporting issues or major issues. A question mark means at least one feed is unavailable and no issues were confirmed. Maintenance is shown in the popup only. Enable **Desktop alerts** for new incidents, escalations to major issues and confirmed recoveries. Existing issues are not replayed on opt-in. Unknown results never trigger recoveries. Changes between checks and separate incidents at the same severity may be missed.

 Green means operational, amber indicates an issue or maintenance, red indicates a major issue and gray means checking or unknown. Vendor reports can lag. No incident history.

## Compatibility and privacy
The status.slack.com alias uses [Slack’s current feed](https://docs.slack.dev/reference/slack-status-api/). Other HTTPS domains must serve a public [Statuspage summary](https://www.githubstatus.com/api) at /api/v2/summary.json without redirects. Use the final status domain. Ordinary HTML pages, private dashboards and other formats show Unknown.

The domain list, preferences and latest results including incident summaries, last known levels and check times are stored locally. Desktop alerts may display public incident titles on your screen. Slack access is declared at install. Optional HTTPS access is requested per added host and removed when deleted. Requests go directly to those hosts without cookies. No analytics, browsing history access, content scripts or backend.

## Development
Requires Chrome 120 or later. No build step. Run `node --test` with Node 22 or newer. To check manually, reopen after adding a site, verify duplicate prevention, try Refresh offline and remove a site. Package only the contents of extension/ for distribution.
