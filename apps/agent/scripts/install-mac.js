#!/usr/bin/env node
/**
 * Packages Electron runtime as "Gramik PMS.app" and installs to ~/Applications.
 */
const { existsSync, mkdirSync, rmSync, writeFileSync, cpSync } = require('fs');
const { join } = require('path');
const { homedir } = require('os');
const { execSync } = require('child_process');

const agentRoot = join(__dirname, '..');
const repoRoot = join(agentRoot, '..', '..');
const electronApp = join(repoRoot, 'node_modules', 'electron', 'dist', 'Electron.app');
const outDir = join(agentRoot, 'release');
const appOut = join(outDir, 'Gramik PMS.app');
const dest = join(homedir(), 'Applications', 'Gramik PMS.app');
const stageDeps = join(outDir, '_deps');

function run(cmd, opts = {}) {
  execSync(cmd, { stdio: 'inherit', ...opts });
}

if (!existsSync(electronApp)) {
  console.error('Electron.app missing. Run npm install from PMS root.');
  process.exit(1);
}

// Kill previous instances
try {
  run(`pkill -f "Applications/Gramik PMS.app" || true`);
} catch {
  /* ignore */
}

run('npx tsc -p tsconfig.json', { cwd: agentRoot });

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// ditto preserves macOS app bundle structure better than cp
run(`ditto "${electronApp}" "${appOut}"`);

const plist = join(appOut, 'Contents', 'Info.plist');
for (const cmd of [
  'Set :CFBundleName Gramik PMS',
  'Set :CFBundleDisplayName Gramik PMS',
  'Set :CFBundleIdentifier com.gramik.pms',
  'Set :CFBundleExecutable Electron',
]) {
  run(`/usr/libexec/PlistBuddy -c "${cmd}" "${plist}"`);
}
try {
  run(
    `/usr/libexec/PlistBuddy -c "Delete :ElectronAsarIntegrity" "${plist}"`,
  );
} catch {
  /* optional */
}
try {
  run(
    `/usr/libexec/PlistBuddy -c "Add :NSScreenCaptureUsageDescription string Gramik PMS captures desktop screenshots during scheduled work hours for authorized workplace monitoring." "${plist}"`,
  );
} catch {
  run(
    `/usr/libexec/PlistBuddy -c "Set :NSScreenCaptureUsageDescription Gramik PMS captures desktop screenshots during scheduled work hours for authorized workplace monitoring." "${plist}"`,
  );
}

const appDir = join(appOut, 'Contents', 'Resources', 'app');
mkdirSync(join(appDir, 'src'), { recursive: true });
cpSync(join(agentRoot, 'dist'), join(appDir, 'dist'), { recursive: true });
cpSync(join(agentRoot, 'src', 'renderer'), join(appDir, 'src', 'renderer'), { recursive: true });
// Ensure branding assets are present even if nested copy edge-cases appear
mkdirSync(join(appDir, 'src', 'renderer', 'assets'), { recursive: true });
const logoSrc = join(agentRoot, 'src', 'renderer', 'assets', 'gramik-logo.png');
if (existsSync(logoSrc)) {
  cpSync(logoSrc, join(appDir, 'src', 'renderer', 'assets', 'gramik-logo.png'));
}
writeFileSync(
  join(appDir, 'package.json'),
  JSON.stringify(
    { name: 'gramik-pms', version: '1.0.0', main: 'dist/main/main.js', productName: 'Gramik PMS' },
    null,
    2,
  ),
);

// Install runtime deps outside the .app, then copy in (avoids breaking bundle)
rmSync(stageDeps, { recursive: true, force: true });
mkdirSync(stageDeps, { recursive: true });
writeFileSync(
  join(stageDeps, 'package.json'),
  JSON.stringify({ name: 'gramik-pms-deps', private: true }, null, 2),
);
run(
  'npm install electron-store@8.2.0 screenshot-desktop@1.15.0 uuid@11.1.0 --omit=dev --no-fund --no-audit',
  { cwd: stageDeps },
);
cpSync(join(stageDeps, 'node_modules'), join(appDir, 'node_modules'), { recursive: true });

mkdirSync(join(homedir(), 'Applications'), { recursive: true });
rmSync(dest, { recursive: true, force: true });
run(`ditto "${appOut}" "${dest}"`);
try {
  run(`xattr -cr "${dest}"`);
} catch {
  /* ignore */
}

// Refresh LaunchServices so "open" finds the executable
try {
  run(
    `/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "${dest}"`,
  );
} catch {
  /* ignore */
}

console.log(`Installed: ${dest}`);
run(`open "${dest}"`);
