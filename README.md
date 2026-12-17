# StatusDock

A Chrome Manifest V3 toolbar popup for checking vendor-reported service health.

## Try it
1. Unzip the project. Open chrome://extensions in desktop Chrome.
2. Enable Developer mode, choose Load unpacked and select the extension folder containing manifest.json.
3. Pin StatusDock and open it. Slack is included. Add www.githubstatus.com and allow access to that host. Click a service name for the original page. Use × to remove it.

## Monitoring in v0.2.1
Checks run on open, Refresh and list changes. Each service has its own background schedule while Chrome runs. Operational services refresh hourly. Issues, major issues, maintenance and unknown feeds retry every 30 minutes. Recovery restores hourly checks. Opening the popup or refreshing checks all services immediately and restarts their timers. Chrome may delay checks during sleep. Disable **Auto-check** for manual use and to clear the badge. The popup follows your system light or dark theme. Service initials are generated locally.

The toolbar count includes services reporting issues or major issues. A question mark means at least one feed is unavailable and no issues were confirmed. Maintenance is shown in the popup only. Enable **Desktop alerts** for new incidents, escalations to major issues and confirmed recoveries. Existing issues are not replayed on opt-in. Unknown results never trigger recoveries. Changes between checks and separate incidents at the same severity may be missed.

 Green means operational, amber indicates an issue or maintenance, red indicates a major issue and gray means checking or unknown. Vendor reports can lag. No incident history.

## Compatibility and privacy
The status.slack.com alias uses [Slack’s current feed](https://docs.slack.dev/reference/slack-status-api/). Other HTTPS domains must serve a public [Statuspage summary](https://www.githubstatus.com/api) at /api/v2/summary.json without redirects. Use the final status domain. Ordinary HTML pages, private dashboards and other formats show Unknown.

The domain list, preferences and last known status levels and next check times are stored locally. Desktop alerts may display public incident titles on your screen. Slack access is declared at install. Optional HTTPS access is requested per added host and removed when deleted. Requests go directly to those hosts without cookies. No analytics, browsing history access, content scripts or backend.

## Development
Requires Chrome 120 or later. No build step. Run `node --test` with Node 22 or newer. To check manually, reopen after adding a site, verify duplicate prevention, try Refresh offline and remove a site. Package only the contents of extension/ for distribution.
