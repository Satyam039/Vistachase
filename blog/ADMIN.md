# Tourism Banff — admin panel

Open **/admin** on the blog (for example `http://13.50.3.165/admin`) and sign in.

| Screen | What it does |
| --- | --- |
| Posts | Every post, published and draft. Search, filter, Edit, View/Preview, Publish/Unpublish, Delete. |
| New post | Title, summary, sections (heading, text, optional bullet list, tip box, picture), sources, cover picture, web address, section of the site, destination, season, tags, home page placement, partner boxes. **Publish** puts it live; **Save draft** keeps it hidden. |
| Pictures | Upload pictures (JPG, PNG, WebP, AVIF, GIF, up to 8 MB) and delete uploads that no post uses. |
| Settings | Site name, tagline, Google description, home page banner (picture, headline, lines) and footer text. |

Changes show on the website straight away; no rebuild is needed.

## One-time server setup

1. Create `blog/.env.local` on the server (git ignores it):

   ```bash
   cd /home/ubuntu/Vistachase/blog
   cat > .env.local <<ENV
   BLOG_ADMIN_EMAIL=admin@example.com
   BLOG_ADMIN_PASSWORD=<a long password, at least 10 characters>
   BLOG_SESSION_SECRET=$(openssl rand -hex 32)
   ENV
   chmod 600 .env.local
   ```

   Optional: `BLOG_DATA_DIR=/home/ubuntu/tourism-banff-data` to keep posts and uploads outside the
   repo folder. Default is `blog/storage/` (git ignores it, deploys never touch it).

2. Let nginx accept picture uploads (its default limit is 1 MB). In
   `/etc/nginx/sites-available/tourism-banff`, inside `server { ... }`, add
   `client_max_body_size 10m;`, then `sudo nginx -t && sudo systemctl reload nginx`.

3. Rebuild and restart the blog:

   ```bash
   cd /home/ubuntu/Vistachase/blog && npm ci && npm run build && pm2 restart tourism-banff-blog
   ```

Changing the password or the secret signs everyone out. After eight wrong passwords in 15
minutes from one address, that address has to wait.

## Where the content lives

- `storage/content.json`: all posts and settings. Created on the first save; until then the
  built-in posts in `src/data/articles.ts` are shown. The previous version is kept as
  `content.json.bak` on every save.
- `storage/uploads/`: uploaded pictures, served at `/uploads/<name>`.

Back up the `storage/` folder (or `BLOG_DATA_DIR`) along with the database backups.
