/** Code shown on the site. Lifted from the Tagr repository so the site never drifts from the README. */

export const COMPOSE = `services:
  tagr:
    image: ghcr.io/suitux/tagr:latest
    container_name: tagr
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      - PUID=1000
      - PGID=1000
      - NODE_ENV=production
      - DATABASE_URL=file:/data/tagr.db
      - AUTH_SECRET=paste-your-generated-secret-here
      - AUTH_USER=admin
      - AUTH_PASSWORD=your-password-here
      - AUTH_URL=https://your-domain.com
    volumes:
      - sqlite_data:/data
      - /path/to/your/music:/music

volumes:
  sqlite_data:`;

export const DOCKER_RUN = `docker run -d \\
  --name tagr \\
  -p 3000:3000 \\
  -e PUID=1000 \\
  -e PGID=1000 \\
  -e DATABASE_URL=file:/data/tagr.db \\
  -e AUTH_SECRET=paste-your-generated-secret-here \\
  -e AUTH_USER=admin \\
  -e AUTH_PASSWORD=your-password-here \\
  -v tagr_data:/data \\
  -v /path/to/your/music:/music \\
  ghcr.io/suitux/tagr:latest`;

export const MANUAL = `git clone https://github.com/suitux/Tagr.git
cd Tagr
pnpm install
pnpm build && pnpm start`;

export const ENV_FILE = `DATABASE_URL=file:./data/tagr.db
AUTH_SECRET="c5398a60cfd61607192d74ae8db237aaeaa07a98cd8ecdb8776c86eb87376ba3"
AUTH_USER="admin"
AUTH_PASSWORD="admin"
MUSIC_FOLDERS="/Users/youruser/Music,/Volumes/External/Music"`;

export const SECRET = 'openssl rand -hex 32';

export const COMPOSE_UP = 'docker compose up -d';

export const FETCH_COMPOSE =
  'wget https://raw.githubusercontent.com/suitux/Tagr/main/docker-compose.yml';

export const UPDATE = 'docker compose pull && docker compose up -d';

export const MULTI_MOUNT = `volumes:
  - /home/user/Music:/music/library
  - /mnt/nas/Music:/music/nas`;

export const BACKUP = `docker compose stop tagr
docker run --rm -v sqlite_data:/data -v "$PWD":/backup alpine \\
  tar czf /backup/tagr-db-backup.tar.gz -C /data .
docker compose start tagr`;

export const CADDY = `tagr.example.com {
  reverse_proxy localhost:3000
}`;

export const NGINX = `server {
  listen 443 ssl;
  server_name tagr.example.com;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}`;

export const SSO_ENV = `environment:
  - AUTH_PROXY_HEADER=Remote-User
  # The address (or subnet) your proxy connects from. Find it with:
  #   docker network inspect <network> | grep Subnet
  - AUTH_PROXY_ALLOWED_IPS=172.18.0.0/16`;

export const OIDC_ENV = `environment:
  - AUTH_URL=https://tagr.example.com
  - AUTH_OIDC_ISSUER=https://auth.example.com/application/o/tagr/
  - AUTH_OIDC_ID=your-client-id
  - AUTH_OIDC_SECRET=your-client-secret
  - AUTH_OIDC_NAME=Authentik
  # Optional: members of this group are the admin
  - AUTH_OIDC_ADMIN_GROUP=tagr-admins
  # Optional: create an account the first time someone signs in
  - AUTH_OIDC_AUTO_CREATE=true`;

export const SSO_AUTHELIA = `services:
  tagr:
    image: ghcr.io/suitux/tagr:latest
    # No "ports:" here. Only Traefik may reach Tagr.
    environment:
      - AUTH_PROXY_HEADER=Remote-User
      - AUTH_PROXY_ALLOWED_IPS=172.18.0.0/16
    labels:
      - traefik.enable=true
      - traefik.http.routers.tagr.rule=Host(\`tagr.example.com\`)
      - traefik.http.routers.tagr.middlewares=authelia@docker
      - traefik.http.services.tagr.loadbalancer.server.port=3000

  authelia:
    labels:
      - traefik.http.middlewares.authelia.forwardAuth.address=http://authelia:9091/api/authz/forward-auth
      - traefik.http.middlewares.authelia.forwardAuth.trustForwardHeader=true
      - traefik.http.middlewares.authelia.forwardAuth.authResponseHeaders=Remote-User,Remote-Groups,Remote-Email,Remote-Name`;

export const SSO_AUTHENTIK = `services:
  tagr:
    environment:
      - AUTH_PROXY_HEADER=X-authentik-username
      - AUTH_PROXY_ALLOWED_IPS=172.18.0.0/16
    labels:
      - traefik.enable=true
      - traefik.http.routers.tagr.rule=Host(\`tagr.example.com\`)
      - traefik.http.routers.tagr.middlewares=authentik@docker
      - traefik.http.services.tagr.loadbalancer.server.port=3000

  authentik-proxy:
    labels:
      - traefik.enable=true
      # The outpost needs its own path on the Tagr host for the sign-in callback
      - traefik.http.routers.authentik-outpost.rule=Host(\`tagr.example.com\`) && PathPrefix(\`/outpost.goauthentik.io/\`)
      - traefik.http.services.authentik-outpost.loadbalancer.server.port=9000
      - traefik.http.middlewares.authentik.forwardauth.address=http://authentik-proxy:9000/outpost.goauthentik.io/auth/traefik
      - traefik.http.middlewares.authentik.forwardauth.trustForwardHeader=true
      - traefik.http.middlewares.authentik.forwardauth.authResponseHeaders=X-authentik-username,X-authentik-groups,X-authentik-email,X-authentik-name,X-authentik-uid`;

export const SSO_OAUTH2_PROXY = `services:
  oauth2-proxy:
    image: quay.io/oauth2-proxy/oauth2-proxy:latest
    command:
      - --upstream=http://tagr:3000
      - --pass-user-headers=true
      # ...plus your provider, client id, client secret and cookie secret

  tagr:
    environment:
      - AUTH_PROXY_HEADER=X-Forwarded-Preferred-Username
      # The address of the oauth2-proxy container
      - AUTH_PROXY_ALLOWED_IPS=172.18.0.0/16`;

export const SSO_CLOUDFLARE = `services:
  cloudflared:
    image: cloudflare/cloudflared:latest
    command: tunnel run
    environment:
      - TUNNEL_TOKEN=your-tunnel-token
    # Public hostname of the tunnel -> http://tagr:3000

  tagr:
    # No "ports:" here. Only the tunnel may reach Tagr.
    environment:
      - AUTH_PROXY_HEADER=Cf-Access-Authenticated-User-Email
      # The address of the cloudflared container. Never a public range.
      - AUTH_PROXY_ALLOWED_IPS=172.18.0.0/16`;

export const SSO_CADDY = `tagr.example.com {
  forward_auth authelia:9091 {
    uri /api/authz/forward-auth
    copy_headers Remote-User Remote-Groups Remote-Email Remote-Name
  }
  reverse_proxy tagr:3000
}`;
