# StatusDock

A Chrome Manifest V3 toolbar popup for checking vendor-reported service health.

## Try it
1. Unzip the project. Open chrome://extensions in desktop Chrome.
2. Enable Developer mode, choose Load unpacked and select the extension folder containing manifest.json.
3. Pin StatusDock and open it. Slack is included. Add www.githubstatus.com and allow access to that host. Click a service name for the original page. Use × to remove it.

## IT operations in v0.5.0

- **Copy update** on a service or History entry prepares a plain-text incident update for Slack, Teams, email or a ticket. Review it before pasting. All times in copied updates and CSV files are UTC. If clipboard access fails, select the text in the fallback box. Nothing is posted automatically.
- **History → Export CSV** downloads all retained incidents with current group names, components, timestamps, closure reason and timeline. Treat the file as internal data.
- **Settings → Service groups** assigns one optional group per service. Matching names appear together on the Services tab. Save before exporting.
- **Settings → Quiet hours** silences desktop notifications on a daily local schedule, including overnight ranges. Checks, badges and history continue. The end time is exclusive and suppressed alerts are not replayed.
- **Settings → Export JSON** saves the service list, groups, effective monitoring and alert preferences and quiet hours. Files contain no history or permission grants. **Import JSON** previews up to 200 services in a file up to 128 KiB. Review domains and preferences, then approve the Chrome request. Import merges services, updates matching group names and replaces unlocked preferences. Existing services and history remain. Only import files from trusted sources.

### Managed Chrome installations

Configure these optional extension policies for the installed extension ID. The schema is in `extension/policy.json`. Example policy values follow.

```json
{
  "AutoCheck": true,
  "DisableAlerts": false,
  "QuietHours": "22:00-07:00"
}
```

AutoCheck locks automatic checks on or off. Manual refresh remains available. DisableAlerts set to true prevents desktop notifications. False leaves the choice to the user. QuietHours locks a valid 24-hour local range, or an empty string to enforce no quiet hours. Invalid ranges are ignored. Omit a key to leave control with the user. Policy does not grant host access or notification permissions. Verify effective values in chrome://policy and reopen Settings.

## Incident history and maintenance

- **Services** shows affected components when vendors include them in Slack or Statuspage feeds.
- **History** lists incidents observed since installation or update. Expand **Timeline** to see stage changes captured during checks. First and last sightings are local check times. An incident seen once has no measurable duration. The observed span can include gaps in coverage. The vendor page is the best source for exact times.
- **Maintenance** lists upcoming and active windows in local time for feeds that publish scheduled maintenance with start dates. Slack’s current feed has no separate maintenance calendar here.

History uses existing checks and adds no permissions or requests. Checks can miss brief incidents or intermediate stages. A failed request leaves the incident open. If the feed drops an incident while another continues, its timeline says “No longer listed.” A service-wide return to normal is labeled “Service operational.”

The extension prunes historical records during checks after 30 days of inactivity or closure, with limits of 300 incidents and 50 recent stage changes per incident. Removing a service removes its observations on the next scan. A service can show up to 30 scheduled windows and up to 20 component names per list.

## Monitoring
Each service draws a fresh random delay of 0–5 minutes after each check. Healthy services refresh after 60–65 minutes. Issues, maintenance and unknown results retry after 30–35 minutes. A confirmed recovery restores the longer interval. Chrome can delay checks during sleep.

Opening the popup reuses results until due. With auto-check on, first checks, overdue checks on startup and checks missed by more than one minute are spread over a random 30 seconds to 5 minutes per service and installation. The popup shows Scheduled until the check runs. **Refresh** preserves pending slots and reuses results less than one minute old. With auto-check off, manual checks run without startup delay. After HTTP 429, automatic and manual checks respect the provider’s Retry-After deadline (30 minutes if absent or invalid). Both manual and automatic retries respect the randomized deadline. Automatic retries apply jitter after the later of the usual interval and that deadline.

Disable **Auto-check** for manual use and to clear the badge. The popup follows your system light or dark theme. Service initials are generated locally.

The toolbar count includes services reporting issues or major issues. A question mark means at least one feed is unavailable and no issues were confirmed. Maintenance is shown in the popup only. Enable **Desktop alerts** for new incidents, escalations to major issues and confirmed recoveries. Existing issues are not replayed on opt-in. Unknown results never trigger recoveries. Changes between checks and separate incidents at the same severity may be missed.

Green means operational, amber indicates an issue or maintenance, red indicates a major issue and gray means checking or unknown. Vendor reports can lag.

## Compatibility and privacy
The status.slack.com alias uses [Slack’s current feed](https://docs.slack.dev/reference/slack-status-api/). Other HTTPS domains must serve a public [Statuspage summary](https://www.githubstatus.com/api) at /api/v2/summary.json without redirects. Use the final status domain. Ordinary HTML pages, private dashboards and other formats show Unknown.

The incident history, domain list, preferences and latest results including incident summaries, last known levels and check times are stored locally. Desktop alerts may display public incident titles on your screen. Slack access is declared at install. Optional HTTPS access is requested per added host and removed when deleted. Requests go directly to those hosts without cookies. No analytics, browsing history access, content scripts or backend.

## Development
Requires Chrome 120 or later. No build step. Run `node --test` with Node 22 or newer. To check manually, reopen after adding a site, verify duplicate prevention, try Refresh offline and remove a site. Package only the contents of extension/ for distribution.

## Review build 0.5.1

Monitoring supports up to 200 services. At most eight feed checks run simultaneously per installation. Responses over 2 MiB are rejected and individual cached summaries over 24 KiB retain only the overall status and a link to the service. If local storage runs out of space, StatusDock retries with the 50 most recent observations. A failed scheduled scan retries after 5–10 minutes. Opening a current cached view does not rewrite history.

Run the browser smoke test in a disposable development checkout with Node 22 or newer and Playwright installed. Run `npx playwright install chromium`, then `node checks/desktop.mjs` from the project root in a desktop session. The test uses a temporary Chromium profile. Managed policy deployment, native notification delivery and live vendor accuracy require separate verification.
