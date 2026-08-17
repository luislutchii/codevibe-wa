// ecosystem.config.js
// PM2 configuration para múltiplos workers Baileys no Oracle Cloud
// Uso: pm2 start ecosystem.config.js && pm2 startup && pm2 save

module.exports = {
  apps: Array.from({ length: 4 }, (_, i) => ({
    name: `codevibe-worker-${i + 1}`,
    script: 'npm',
    args: 'run start:worker',
    env: {
      WORKER_ID: String(i + 1),
      NODE_ENV: 'production'
    },
    instances: 1,
    exec_mode: 'fork',
    max_memory_restart: '4G',
    error_file: `/var/log/pm2/worker-${i + 1}-error.log`,
    out_file: `/var/log/pm2/worker-${i + 1}-out.log`,
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    watch: false,
    autorestart: true,
    max_restarts: 10,
    min_uptime: '10s',
    kill_timeout: 5000,
    listen_timeout: 8000,
    env_production: {
      NODE_ENV: 'production',
      WORKER_ENABLED: 'true'
    }
  }))
};