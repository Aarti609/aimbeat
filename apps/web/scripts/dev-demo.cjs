const { spawn } = require('node:child_process');

const nextCli = require.resolve('next/dist/bin/next', { paths: [process.cwd()] });
const child = spawn(process.execPath, [nextCli, 'dev'], {
  env: { ...process.env, NEXT_PUBLIC_DEMO_MODE: 'true' },
  stdio: 'inherit',
});

child.on('error', (error) => {
  console.error('Unable to start the Next.js demo server:', error);
  process.exitCode = 1;
});

child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
