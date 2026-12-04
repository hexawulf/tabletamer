// pm2 process definition. No absolute host paths are committed to this public
// repo: the script and cwd resolve from this file's own directory (in
// production the repo is deployed at ~/projects/tabletamer), and the logs go
// to ~/logs. The resolved production paths are therefore unchanged —
// <deploy>/dist/index.js, <deploy>, ~/logs/tabletamer-out.log and
// ~/logs/tabletamer-err.log — and server/ecosystem.config.test.ts pins them.
const os = require("os");
const path = require("path");

const appRoot = __dirname;

module.exports = {
  apps: [
    {
      name: "tabletamer",
      script: path.join(appRoot, "dist", "index.js"),
      cwd: appRoot,
      env: {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: 5000,
      },
      // TT-09: never watch dist in production — a rebuild would restart the
      // process mid-build.
      watch: false,
      max_memory_restart: "300M",
      restart_delay: 2000,
      max_restarts: 10,
      out_file: path.join(os.homedir(), "logs", "tabletamer-out.log"),
      error_file: path.join(os.homedir(), "logs", "tabletamer-err.log"),
      merge_logs: true,
    },
  ],
};
