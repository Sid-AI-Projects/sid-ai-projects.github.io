# Climate gateway

Lets the Climate web app control your car without putting Tesla credentials in the browser.

```
iPhone web app ──(passcode)──> gateway (server.js) ──> tesla-http-proxy (signs commands) ──> Tesla Fleet API
```

The gateway only allows `wake_up`, `auto_conditioning_start/stop`, `set_temps` and `remote_seat_heater_request`.

## What you need first
1. A Tesla developer app (developer.tesla.com) with its **client ID** (and secret, if it has one). Scopes: `vehicle_cmds`, `vehicle_device_data`.
2. The **private key** that matches the public key already hosted at
   `https://sid-ai-projects.github.io/.well-known/appspecific/com.tesla.3p.public-key.pem`.
3. The key **added to your car** (open `https://tesla.com/_ak/sid-ai-projects.github.io` on your phone with the Tesla app).
4. A **refresh token** for your Tesla account (from the OAuth authorization-code flow for your app).

## Environment variables
| Name | Value |
|---|---|
| `WIDGET_PASSCODE` | A long random string (12+ chars). Type this into the web app's Passcode field. |
| `TESLA_CLIENT_ID` | From your Tesla developer app |
| `TESLA_CLIENT_SECRET` | Only if your app has one |
| `TESLA_REFRESH_TOKEN` | Your initial refresh token |
| `TESLA_PRIVATE_KEY` | Full contents of the private key PEM |
| `ALLOWED_ORIGIN` | Defaults to `https://sid-ai-projects.github.io` |

Tesla rotates the refresh token on use, so mount a **persistent disk at `/data`**; the gateway keeps the latest token there.
Without it the token is lost on every restart and you'd have to paste a new one.

## Deploy (Render example)
New Web Service from this repo, runtime Docker, root directory `tesla-climate-widget/proxy`, add the variables above and a 1 GB disk at `/data`.
Then in the web app: Connection settings, set **API base URL** to your service URL, **VIN**, **Passcode**, Save.

Treat the private key and refresh token like passwords: only set them as environment variables on the host, never commit them.
