import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const execFileAsync = promisify(execFile);

const DIST_DIR = path.resolve(process.cwd(), process.argv[2] ?? 'dist');
const MIN_COMPRESS_BYTES = 256;

const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.svg',
  '.json',
  '.xml',
  '.txt',
  '.wasm',
]);

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg']);

const SKIP_EXTS = new Set(['.br', '.gz', '.webp', '.avif', '.gif', '.mp3', '.map']);

async function hasCommand(command, args = ['-version']) {
  try {
    await execFileAsync(command, args, { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

async function detectImageEncoders() {
  const hasCwebp = await hasCommand('cwebp', ['-version']);
  const hasAvifenc = await hasCommand('avifenc', ['--version']);
  const hasMagick = await hasCommand('magick', ['-version']);

  let magickSupportsWebp = false;
  let magickSupportsAvif = false;
  if (hasMagick) {
    try {
      const { stdout } = await execFileAsync('magick', ['-list', 'format'], { timeout: 10000 });
      magickSupportsWebp = /^\s*WEBP\*?\s+.*\brw/im.test(stdout);
      magickSupportsAvif = /^\s*AVIF\*?\s+.*\brw/im.test(stdout);
    } catch {
      magickSupportsWebp = false;
      magickSupportsAvif = false;
    }
  }

  return {
    webp: hasCwebp ? 'cwebp' : magickSupportsWebp ? 'magick' : null,
    avif: hasAvifenc ? 'avifenc' : magickSupportsAvif ? 'magick' : null,
  };
}

async function collectFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectFiles(fullPath)));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

async function runPool(items, concurrency, worker) {
  let index = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}

async function encodeWebp(inputPath, outputPath, encoder) {
  if (encoder === 'cwebp') {
    await execFileAsync(
      'cwebp',
      ['-quiet', '-q', '85', '-alpha_q', '90', '-m', '6', inputPath, '-o', outputPath],
      { timeout: 60000 },
    );
  } else if (encoder === 'magick') {
    await execFileAsync(
      'magick',
      [
        inputPath,
        '-quality',
        '85',
        '-define',
        'webp:alpha-quality=90',
        '-define',
        'webp:method=6',
        outputPath,
      ],
      { timeout: 60000 },
    );
  }
}

async function encodeAvif(inputPath, outputPath, encoder) {
  if (encoder === 'avifenc') {
    await execFileAsync(
      'avifenc',
      ['--qcolor', '65', '--qalpha', '80', '--speed', '6', inputPath, outputPath],
      { timeout: 120000 },
    );
  } else if (encoder === 'magick') {
    await execFileAsync(
      'magick',
      [inputPath, '-quality', '65', '-define', 'heic:speed=6', outputPath],
      { timeout: 120000 },
    );
  }
}

function replaceExtension(filePath, newExt) {
  const ext = path.extname(filePath);
  return filePath.slice(0, filePath.length - ext.length) + newExt;
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} Ko`;
  }
  return `${bytes} o`;
}

function formatSaving(orig, next) {
  if (orig <= 0) return '0.0%';
  return `-${(((orig - next) / orig) * 100).toFixed(1)}%`;
}

async function main() {
  const stat = await fs.stat(DIST_DIR).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new Error(`Répertoire introuvable : ${DIST_DIR}`);
  }

  const allFiles = await collectFiles(DIST_DIR);
  const compressibleFiles = [];
  const imageFiles = [];

  for (const filePath of allFiles) {
    const ext = path.extname(filePath).toLowerCase();
    if (SKIP_EXTS.has(ext)) {
      continue;
    }
    if (COMPRESSIBLE_EXTS.has(ext)) {
      compressibleFiles.push(filePath);
    } else if (IMAGE_EXTS.has(ext)) {
      imageFiles.push(filePath);
    }
  }

  // 1. Pre-compression Gzip + Brotli (Node built-in zlib)
  const textStats = { count: 0, orig: 0, gzCount: 0, gzBytes: 0, brCount: 0, brBytes: 0 };
  for (const filePath of compressibleFiles) {
    const content = await fs.readFile(filePath);
    if (content.length < MIN_COMPRESS_BYTES) {
      continue;
    }
    textStats.count++;
    textStats.orig += content.length;

    const gz = zlib.gzipSync(content, { level: 9 });
    if (gz.length < content.length) {
      await fs.writeFile(`${filePath}.gz`, gz);
      textStats.gzCount++;
      textStats.gzBytes += gz.length;
    } else {
      textStats.gzBytes += content.length;
    }

    const br = zlib.brotliCompressSync(content, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
        [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: content.length,
      },
    });
    if (br.length < content.length) {
      await fs.writeFile(`${filePath}.br`, br);
      textStats.brCount++;
      textStats.brBytes += br.length;
    } else {
      textStats.brBytes += content.length;
    }
  }

  // 2. Modern image variants (WebP + AVIF via system encoders)
  const encoders = await detectImageEncoders();
  const requireImages = process.env['FBJS_REQUIRE_IMAGE_ENCODERS'] === 'true';

  if (!encoders.webp) {
    const msg = '[optimize] Aucun encodeur WebP disponible (cwebp ou magick requis).';
    if (requireImages) throw new Error(msg);
    console.warn(msg);
  }
  if (!encoders.avif) {
    const msg = '[optimize] Aucun encodeur AVIF disponible (avifenc ou magick+libheif requis).';
    if (requireImages) throw new Error(msg);
    console.warn(msg);
  }

  const imgStats = {
    count: imageFiles.length,
    orig: 0,
    webpCount: 0,
    webpBytes: 0,
    avifCount: 0,
    avifBytes: 0,
  };

  const concurrency = Math.max(1, Math.min(4, os.cpus().length || 2));

  await runPool(imageFiles, concurrency, async (filePath) => {
    const origSize = (await fs.stat(filePath)).size;
    imgStats.orig += origSize;

    if (encoders.webp) {
      const targetWebp = replaceExtension(filePath, '.webp');
      const tmpWebp = path.join(path.dirname(targetWebp), `.tmp-${path.basename(targetWebp)}`);
      try {
        await encodeWebp(filePath, tmpWebp, encoders.webp);
        const newSize = (await fs.stat(tmpWebp)).size;
        if (newSize > 0 && newSize < origSize) {
          await fs.rename(tmpWebp, targetWebp);
          imgStats.webpCount++;
          imgStats.webpBytes += newSize;
        } else {
          await fs.rm(tmpWebp, { force: true });
          imgStats.webpBytes += origSize;
        }
      } catch (err) {
        await fs.rm(tmpWebp, { force: true });
        imgStats.webpBytes += origSize;
        console.warn(`[optimize] Échec WebP pour ${path.relative(DIST_DIR, filePath)}: ${err.message}`);
      }
    }

    if (encoders.avif) {
      const targetAvif = replaceExtension(filePath, '.avif');
      const tmpAvif = path.join(path.dirname(targetAvif), `.tmp-${path.basename(targetAvif)}`);
      try {
        await encodeAvif(filePath, tmpAvif, encoders.avif);
        const newSize = (await fs.stat(tmpAvif)).size;
        if (newSize > 0 && newSize < origSize) {
          await fs.rename(tmpAvif, targetAvif);
          imgStats.avifCount++;
          imgStats.avifBytes += newSize;
        } else {
          await fs.rm(tmpAvif, { force: true });
          imgStats.avifBytes += origSize;
        }
      } catch (err) {
        await fs.rm(tmpAvif, { force: true });
        imgStats.avifBytes += origSize;
        console.warn(`[optimize] Échec AVIF pour ${path.relative(DIST_DIR, filePath)}: ${err.message}`);
      }
    }
  });

  console.log(`[optimize] Texte (${textStats.count} fichiers, ${formatBytes(textStats.orig)}) :`);
  console.log(
    `[optimize]   gzip   : ${textStats.gzCount}/${textStats.count} générés → ${formatBytes(textStats.gzBytes)} (${formatSaving(textStats.orig, textStats.gzBytes)})`,
  );
  console.log(
    `[optimize]   brotli : ${textStats.brCount}/${textStats.count} générés → ${formatBytes(textStats.brBytes)} (${formatSaving(textStats.orig, textStats.brBytes)})`,
  );
  console.log(
    `[optimize] Images (${imgStats.count} fichiers, ${formatBytes(imgStats.orig)}, encodeurs webp=${encoders.webp ?? 'aucun'}, avif=${encoders.avif ?? 'aucun'}) :`,
  );
  if (encoders.webp) {
    console.log(
      `[optimize]   webp   : ${imgStats.webpCount}/${imgStats.count} générés → ${formatBytes(imgStats.webpBytes)} (${formatSaving(imgStats.orig, imgStats.webpBytes)})`,
    );
  }
  if (encoders.avif) {
    console.log(
      `[optimize]   avif   : ${imgStats.avifCount}/${imgStats.count} générés → ${formatBytes(imgStats.avifBytes)} (${formatSaving(imgStats.orig, imgStats.avifBytes)})`,
    );
  }
}

await main();
