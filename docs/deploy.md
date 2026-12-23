# Host DayOS on a free server

DayOS has **no login**, so it must not be open to the internet. This setup runs it on a small always-on server and
uses Tailscale (a private network between your own devices) to reach it. No domain or open ports needed.

- **Server:** Google Cloud `e2-micro` free tier (needs a card on file)
- **Private access:** Tailscale Personal plan
- **Stays on your laptop:** the transcriber, because it records your laptop's audio. It sends transcripts to the server.

## 1. Create the server

Google Cloud console → Compute Engine → Create instance:

| Setting | Value | Why |
|---|---|---|
| Name | `dayos` | used below |
| Region | `us-central1`, `us-west1` or `us-east1` | the only free ones |
| Machine | `e2-micro` | the only free type |
| Boot disk | Ubuntu 24.04 LTS (x86/64), **Standard persistent disk**, 30 GB | the default "Balanced" disk is billed |
| Firewall | leave "Allow HTTP" and "Allow HTTPS" **off** | nothing should be public |

Then set a budget alert (Billing → Budgets) for a small amount, so you hear about any charge.

## 2. Set up the server

Click **SSH** next to the instance, then run:

```bash
# 2 GB of swap: building the web app needs more than the 1 GB of memory
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

curl -fsSL https://get.docker.com | sudo sh
curl -fsSL https://tailscale.com/install.sh | sudo sh
sudo tailscale up --ssh --hostname dayos      # open the link it prints and sign in
whoami                                        # your user name on the server, used below
```

Install Tailscale on your laptop and phone too, signed in to the same account.

## 3. Copy the app from your laptop

```bash
cd ~/test-proj/DayOS
SERVER=<whoami from step 2>@dayos
rsync -az --exclude=.git --filter=':- .gitignore' ./ $SERVER:DayOS/     # skips everything git ignores
scp .env $SERVER:DayOS/.env                              # settings and the Gemini key
```

Run the same `rsync` again whenever you change the code, then repeat the `up` command in step 4.

## 4. Start it

On the server:

```bash
cd ~/DayOS
sudo docker compose -f docker-compose.yml -f docker-compose.server.yml up -d --build
sudo tailscale serve --bg 5420                # the FE_PORT in .env
```

The first `serve` may print a link to turn on HTTPS. It then shows your address, like `https://dayos.<your-tailnet>.ts.net`.
Open it on any device signed in to your Tailscale. It starts again by itself after a reboot.

Never use `tailscale funnel` here: that makes the app public.

## 5. Bring your existing data (optional)

This **replaces** what is on the server, so do it before you start using it there.

```bash
# laptop, with DayOS stopped. Docker mode:
docker compose cp backend:/data/data.db ./dayos-copy.db
# or local mode: cp backend/data.db ./dayos-copy.db
scp dayos-copy.db $SERVER:DayOS/

# server
cd ~/DayOS
sudo docker compose stop backend
sudo docker compose cp dayos-copy.db backend:/data/data.db
sudo docker compose start backend
```

## 6. Point the transcriber at the server

In the laptop's `.env`, then restart the transcriber:

```
MEET_API=https://dayos.<your-tailnet>.ts.net/api
DASHBOARD_URL=https://dayos.<your-tailnet>.ts.net
```

Keep these two lines off the server's `.env`.

## Backups

The data lives on one free machine. Every so often, use **Settings → Data & about → Export everything**, or on the server:

```bash
sudo docker compose cp backend:/data/data.db ~/dayos-$(date +%F).db
```
