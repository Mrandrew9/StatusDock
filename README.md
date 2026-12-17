# StatusDock

A Chrome Manifest V3 toolbar popup for checking vendor-reported service health.

## Try it
1. Unzip the project. Open chrome://extensions in desktop Chrome.
2. Enable Developer mode, choose Load unpacked and select the extension folder containing manifest.json.
3. Pin StatusDock and open it. Slack is included. Add www.githubstatus.com and allow access to that host. Click a service name for the original page. Use × to remove it.

Checks run on open, Refresh and list changes. Green means operational, amber indicates an issue or maintenance, red indicates a major issue and gray means checking or unknown. Vendor reports can lag. No background polling or incident history.

## Compatibility and privacy
The status.slack.com alias uses [Slack’s current feed](https://docs.slack.dev/reference/slack-status-api/). Other HTTPS domains must serve a public [Statuspage summary](https://www.githubstatus.com/api) at /api/v2/summary.json without redirects. Use the final status domain. Ordinary HTML pages, private dashboards and other formats show Unknown.

Only the domain list is stored locally. Slack access is declared at install. Optional HTTPS access is requested per added host and removed when deleted. Requests go directly to those hosts without cookies. No analytics, browsing history access, content scripts or backend.

## Development
No build step. Run `node --test` with Node 22 or newer. To check manually, reopen after adding a site, verify duplicate prevention, try Refresh offline and remove a site. Package only the contents of extension/ for distribution.
