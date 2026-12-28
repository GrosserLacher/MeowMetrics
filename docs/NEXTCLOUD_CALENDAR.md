# Calendar Subscription in Nextcloud (Self-Hosting / Homelab)

When subscribing to the MeowMetrics `.ics` feed from a self-hosted Nextcloud instance over an internal or locally resolved domain (e.g. `https://meow.example.local/calendar/<TOKEN>.ics`), events often do not appear right away. In most cases, one or more of these three Nextcloud checks are blocking the fetch:

1. **DNS resolution** (Nextcloud cannot resolve the local domain)
2. **TLS certificate** (self-signed certificate or local CA such as *mkcert*)
3. **SSRF protection** (Nextcloud blocks private LAN IPs by default)

## 1. Check DNS Resolution

First, verify from the Nextcloud host (or inside the Nextcloud container) that the domain resolves to your reverse proxy IP:

```bash
getent hosts <YOUR-DOMAIN>
```

If this returns `Could not resolve host` or a wrong IP:
* Create a **DNS rewrite / A-record** in your local DNS server (e.g. AdGuard Home, Pi-hole, Unbound) pointing `<YOUR-DOMAIN>` to your reverse proxy IP.
* Verify that the Nextcloud host or container actually uses that local DNS server (`cat /etc/resolv.conf`).
* *Proxmox LXC note:* If the container is set to "Use host settings" while the host points to public DNS servers (e.g. `1.1.1.1`), the local domain will not resolve. Set the local DNS server explicitly in the LXC settings and restart the container.

## 2. Check the Feed & TLS Certificate

Test fetching the feed with `curl` from the Nextcloud host:

```bash
curl -i "https://<YOUR-DOMAIN>/calendar/<TOKEN>.ics"
```

* **Expected:** `HTTP/1.1 200 OK` (or `HTTP/2 200`), `Content-Type: text/calendar; charset=utf-8`, and a body starting with `BEGIN:VCALENDAR`.
* **Error `curl: (60) unable to get local issuer certificate`:** Your reverse proxy uses a self-signed certificate or a custom local CA (e.g. *mkcert*). Nextcloud does not provide a global toggle to ignore untrusted certificates — instead, import that exact certificate (or your root CA) into Nextcloud.

### Import the Certificate into Nextcloud

1. Fetch the certificate directly from your reverse proxy:
   ```bash
   openssl s_client -showcerts -connect <YOUR-DOMAIN>:443 -servername <YOUR-DOMAIN> </dev/null 2>/dev/null \
     | openssl x509 -outform PEM > /tmp/meowmetrics.crt
   ```
   *(If you run your own root CA, you can import its `rootCA.pem`/`.crt` directly instead.)*

2. Copy it into the Nextcloud container and import it via `occ`:
   ```bash
   docker cp /tmp/meowmetrics.crt <NEXTCLOUD-CONTAINER>:/tmp/meowmetrics.crt
   docker exec -u www-data <NEXTCLOUD-CONTAINER> php occ security:certificates:import /tmp/meowmetrics.crt
   ```

3. Remove temporary files and verify the import:
   ```bash
   docker exec <NEXTCLOUD-CONTAINER> rm -f /tmp/meowmetrics.crt
   rm -f /tmp/meowmetrics.crt
   docker exec -u www-data <NEXTCLOUD-CONTAINER> php occ security:certificates
   ```

> **Alternative:** Using a regular Let's Encrypt certificate (e.g. via DNS-01 challenge in your reverse proxy) removes the need for manual certificate imports completely — including on mobile devices.

## 3. Allow Local Remote Servers in Nextcloud (SSRF Protection)

If `<YOUR-DOMAIN>` resolves to a private IP address (e.g. `10.x.x.x`, `172.16.x.x`, or `192.168.x.x`), Nextcloud blocks the request by default with:

```text
Host "<IP>" (<YOUR-DOMAIN>) violates local access rules
```

To allow calendar fetches from your own LAN, enable `allow_local_remote_servers`:

```bash
docker exec -u www-data <NEXTCLOUD-CONTAINER> php occ config:system:set allow_local_remote_servers --value=true --type=boolean
```

## 4. Refresh the Subscription & Check Logs

1. In Nextcloud Calendar, create or update the subscription using **`https://...`** (not `http://` / port `80` when HTTPS is enforced).
2. Trigger the background job manually if you do not want to wait for the next cron cycle:
   ```bash
   docker exec -u www-data <NEXTCLOUD-CONTAINER> php -f /var/www/html/cron.php
   ```
3. If events still do not show up, inspect the Nextcloud logs:
   ```bash
   docker exec -u www-data <NEXTCLOUD-CONTAINER> php occ log:tail 20
   ```

See also: [CALENDAR.md](CALENDAR.md) (Calendar Sync & `.ics` Feed overview).
