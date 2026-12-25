#!/usr/bin/env node
/**
 * Prepara e envia as imagens de arte bíblica (Anselm Project) para o Supabase Storage.
 *
 * Uso local (no seu computador, com a pasta descompactada do ZIP):
 *
 * 1) Otimizar imagens e gerar catalog.json (recomendado instalar sharp temporariamente):
 *    npm i --no-save sharp
 *    node scripts/import-bible-art.mjs --input "C:/caminho/para/imagens" --output "./tmp-bible-art"
 *
 *    (Para apenas copiar os arquivos sem recomprimir, adicione --no-optimize)
 *
 * 2) Enviar tudo para o bucket público `bible-art` no Supabase Storage:
 *    # PowerShell:
 *    $env:SUPABASE_SERVICE_ROLE_KEY="sua-service-role-key"
 *    node scripts/import-bible-art.mjs --input "C:/caminho/para/imagens" --output "./tmp-bible-art" --upload
 *
 *    # Bash/macOS/Linux:
 *    SUPABASE_SERVICE_ROLE_KEY="sua-service-role-key" node scripts/import-bible-art.mjs --input "./imagens" --output "./tmp-bible-art" --upload
 *
 *    (Se já tiver gerado o --output antes e quiser só subir, use --upload-only --output "./tmp-bible-art")
 *
 * Flags úteis:
 *   --max-width 1400     Largura máxima em px (padrão: 1400)
 *   --quality 72         Qualidade WebP 1-100 (padrão: 72)
 *   --concurrency 6      Uploads simultâneos (padrão: 6)
 *   --bucket bible-art   Nome do bucket no Supabase (padrão: bible-art)
 *   --supabase-url URL   URL do projeto (padrão: projeto atual do app)
 *   --skip-existing      Pula arquivos que já existem no bucket (retoma upload interrompido)
 *   --no-optimize        Não recomprime os .webp, apenas copia e gera catalog.json
 *   --upload             Executa o upload ao final da preparação
 *   --upload-only        Apenas envia uma pasta --output já preparada
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { existsSync } from 'node:fs';

const DEFAULT_SUPABASE_URL = 'https://jddepijzyaiufsaaazxn.supabase.co';
const DEFAULT_BUCKET = 'bible-art';
const DEFAULT_MAX_WIDTH = 1280;
const DEFAULT_QUALITY = 68;
const DEFAULT_CONCURRENCY = 6;

const SOURCE_NAME = 'The Anselm Project';
const SOURCE_URL = 'https://www.anselm-project.com/';

// Mapeamento completo dos 66 livros (slug em inglês -> [id normalizado no app, rótulo curto em português])
const BOOK_SLUGS = {
  'genesis': ['gn', 'Gn'],
  'exodus': ['ex', 'Êx'],
  'leviticus': ['lv', 'Lv'],
  'numbers': ['nm', 'Nm'],
  'deuteronomy': ['dt', 'Dt'],
  'joshua': ['js', 'Js'],
  'judges': ['jz', 'Jz'],
  'ruth': ['rt', 'Rt'],
  '1-samuel': ['1sm', '1Sm'],
  '1samuel': ['1sm', '1Sm'],
  '2-samuel': ['2sm', '2Sm'],
  '2samuel': ['2sm', '2Sm'],
  '1-kings': ['1rs', '1Rs'],
  '1kings': ['1rs', '1Rs'],
  '2-kings': ['2rs', '2Rs'],
  '2kings': ['2rs', '2Rs'],
  '1-chronicles': ['1cr', '1Cr'],
  '1chronicles': ['1cr', '1Cr'],
  '2-chronicles': ['2cr', '2Cr'],
  '2chronicles': ['2cr', '2Cr'],
  'ezra': ['ed', 'Ed'],
  'nehemiah': ['ne', 'Ne'],
  'esther': ['et', 'Et'],
  'job': ['jo', 'Jó'], // atenção: 'Jó' normalizado vira 'jo' no bible-art.js; verifique conflito abaixo!
  'psalm': ['sl', 'Sl'],
  'psalms': ['sl', 'Sl'],
  'proverbs': ['pv', 'Pv'],
  'ecclesiastes': ['ec', 'Ec'],
  'song': ['ct', 'Ct'],
  'song-of-solomon': ['ct', 'Ct'],
  'song-of-songs': ['ct', 'Ct'],
  'canticles': ['ct', 'Ct'],
  'isaiah': ['is', 'Is'],
  'jeremiah': ['jr', 'Jr'],
  'lamentations': ['lm', 'Lm'],
  'ezekiel': ['ez', 'Ez'],
  'daniel': ['dn', 'Dn'],
  'hosea': ['os', 'Os'],
  'joel': ['jl', 'Jl'],
  'amos': ['am', 'Am'],
  'obadiah': ['ob', 'Ob'],
  'jonah': ['jn', 'Jn'],
  'micah': ['mq', 'Mq'],
  'nahum': ['na', 'Na'],
  'habakkuk': ['hc', 'Hc'],
  'zephaniah': ['sf', 'Sf'],
  'haggai': ['ag', 'Ag'],
  'zechariah': ['zc', 'Zc'],
  'malachi': ['ml', 'Ml'],
  'matthew': ['mt', 'Mt'],
  'mark': ['mc', 'Mc'],
  'luke': ['lc', 'Lc'],
  'john': ['jo', 'Jo'],
  'acts': ['at', 'At'],
  'romans': ['rm', 'Rm'],
  '1-corinthians': ['1co', '1Co'],
  '1corinthians': ['1co', '1Co'],
  '2-corinthians': ['2co', '2Co'],
  '2corinthians': ['2co', '2Co'],
  'galatians': ['gl', 'Gl'],
  'ephesians': ['ef', 'Ef'],
  'philippians': ['fl', 'Fl'],
  'colossians': ['cl', 'Cl'],
  '1-thessalonians': ['1ts', '1Ts'],
  '1thessalonians': ['1ts', '1Ts'],
  '2-thessalonians': ['2ts', '2Ts'],
  '2thessalonians': ['2ts', '2Ts'],
  '1-timothy': ['1tm', '1Tm'],
  '1timothy': ['1tm', '1Tm'],
  '2-timothy': ['2tm', '2Tm'],
  '2timothy': ['2tm', '2Tm'],
  'titus': ['tt', 'Tt'],
  'philemon': ['fm', 'Fm'],
  'hebrews': ['hb', 'Hb'],
  'james': ['tg', 'Tg'],
  '1-peter': ['1pe', '1Pe'],
  '1peter': ['1pe', '1Pe'],
  '2-peter': ['2pe', '2Pe'],
  '2peter': ['2pe', '2Pe'],
  '1-john': ['1jo', '1Jo'],
  '1john': ['1jo', '1Jo'],
  '2-john': ['2jo', '2Jo'],
  '2john': ['2jo', '2Jo'],
  '3-john': ['3jo', '3Jo'],
  '3john': ['3jo', '3Jo'],
  'jude': ['jd', 'Jd'],
  'revelation': ['ap', 'Ap']
};

// IMPORTANTE: No app, 'Jó' (com acento) e 'Jo' (João) diferem apenas pelo acento!
// Mantemos chaves distintas no catálogo ('jó' vs 'jo') para evitar colisão entre Jó e João.
BOOK_SLUGS.job = ['jó', 'Jó'];

const SORTED_SLUGS = Object.keys(BOOK_SLUGS).sort((a, b) => b.length - a.length);

function parseArgs(argv) {
  const args = {
    input: '',
    output: './tmp-bible-art',
    maxWidth: DEFAULT_MAX_WIDTH,
    quality: DEFAULT_QUALITY,
    concurrency: DEFAULT_CONCURRENCY,
    bucket: process.env.SUPABASE_BIBLE_ART_BUCKET || DEFAULT_BUCKET,
    supabaseUrl: (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, ''),
    optimize: true,
    upload: false,
    uploadOnly: false,
    skipExisting: false
  };
  for (let i = 2; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--input') args.input = argv[++i] || '';
    else if (flag === '--output') args.output = argv[++i] || args.output;
    else if (flag === '--max-width') args.maxWidth = Math.max(400, Number(argv[++i]) || DEFAULT_MAX_WIDTH);
    else if (flag === '--quality') args.quality = Math.max(30, Math.min(95, Number(argv[++i]) || DEFAULT_QUALITY));
    else if (flag === '--concurrency') args.concurrency = Math.max(1, Math.min(16, Number(argv[++i]) || DEFAULT_CONCURRENCY));
    else if (flag === '--bucket') args.bucket = argv[++i] || args.bucket;
    else if (flag === '--supabase-url') args.supabaseUrl = (argv[++i] || args.supabaseUrl).replace(/\/+$/, '');
    else if (flag === '--no-optimize') args.optimize = false;
    else if (flag === '--upload') args.upload = true;
    else if (flag === '--upload-only') { args.uploadOnly = true; args.upload = true; }
    else if (flag === '--skip-existing') args.skipExisting = true;
    else if (flag === '--help' || flag === '-h') {
      console.log('Consulte os comentários no topo de scripts/import-bible-art.mjs para ver todas as opções.');
      process.exit(0);
    }
  }
  return args;
}

function parseArtFilename(filename) {
  const ext = path.extname(filename).toLowerCase();
  if (ext !== '.webp') return null;
  const stem = path.basename(filename, ext).toLowerCase().trim();

  const slug = SORTED_SLUGS.find(candidate => stem.startsWith(`${candidate}-`));
  if (!slug) return null;

  const rest = stem.slice(slug.length + 1);
  const [bookKey, bookLabel] = BOOK_SLUGS[slug];

  // 1) Intervalo entre capítulos: <c1>-<v1>-<c2>-<v2>
  let match = rest.match(/^(\d+)-(\d+)-(\d+)-(\d+)$/);
  if (match) {
    const [, c1, v1, c2, v2] = match.map(Number);
    if (c1 >= 1 && c2 >= c1 && v1 >= 1 && v2 >= 1) {
      const label = c1 === c2
        ? `${bookLabel} ${c1}:${v1}${v2 > v1 ? `–${v2}` : ''}`
        : `${bookLabel} ${c1}:${v1}–${c2}:${v2}`;
      const ranges = [];
      for (let ch = c1; ch <= c2; ch++) {
        const start = ch === c1 ? v1 : 1;
        const end = ch === c2 ? v2 : 999;
        ranges.push({ chapter: ch, start, end });
      }
      return { filename, bookKey, label, ranges, sortKey: c1 * 1000 + v1 };
    }
  }

  // 2) Intervalo no mesmo capítulo: <c>-<v1>-<v2>
  match = rest.match(/^(\d+)-(\d+)-(\d+)$/);
  if (match) {
    const [, c, v1, v2] = match.map(Number);
    if (c >= 1 && v1 >= 1 && v2 >= v1) {
      const label = v2 > v1 ? `${bookLabel} ${c}:${v1}–${v2}` : `${bookLabel} ${c}:${v1}`;
      return { filename, bookKey, label, ranges: [{ chapter: c, start: v1, end: v2 }], sortKey: c * 1000 + v1 };
    }
  }

  // 3) Versículo único: <c>-<v>
  match = rest.match(/^(\d+)-(\d+)$/);
  if (match) {
    const [, c, v] = match.map(Number);
    if (c >= 1 && v >= 1) {
      return { filename, bookKey, label: `${bookLabel} ${c}:${v}`, ranges: [{ chapter: c, start: v, end: v }], sortKey: c * 1000 + v };
    }
  }

  // 4) Capítulo inteiro: <c>
  match = rest.match(/^(\d+)$/);
  if (match) {
    const c = Number(match[1]);
    if (c >= 1) {
      return { filename, bookKey, label: `${bookLabel} ${c}`, ranges: [{ chapter: c, start: 1, end: 999 }], sortKey: c * 1000 };
    }
  }

  return null;
}

async function listFilesRecursive(dir) {
  const results = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...await listFilesRecursive(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function tryLoadSharp(needed) {
  if (!needed) return null;
  try {
    const mod = await import('sharp');
    return mod.default || mod;
  } catch {
    console.warn('\n⚠️  Pacote "sharp" não encontrado. Para recomprimir os WebP e economizar ~70% no plano gratuito do Supabase, rode:');
    console.warn('    npm i --no-save sharp\n');
    console.warn('Continuando sem recompressão (copiando os arquivos originais)...\n');
    return null;
  }
}

async function runPool(items, concurrency, worker) {
  let nextIndex = 0;
  async function runner() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      await worker(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, runner));
}

async function prepareCatalogAndImages(args) {
  if (!args.input || !existsSync(args.input)) {
    throw new Error('Informe uma pasta válida com --input "caminho/para/imagens".');
  }

  const outImagesDir = path.join(args.output, 'images');
  await fs.mkdir(outImagesDir, { recursive: true });

  const sharp = await tryLoadSharp(args.optimize);
  const allFiles = await listFilesRecursive(args.input);
  const webpFiles = allFiles.filter(file => path.extname(file).toLowerCase() === '.webp');

  const unmatched = [];
  const chapters = {};
  const seenNames = new Set();
  const entriesToProcess = [];

  for (const filePath of webpFiles) {
    const baseName = path.basename(filePath);
    const parsed = parseArtFilename(baseName);
    if (!parsed) {
      unmatched.push(baseName);
      continue;
    }
    if (seenNames.has(baseName.toLowerCase())) continue;
    seenNames.add(baseName.toLowerCase());
    entriesToProcess.push({ filePath, parsed });
  }

  if (!entriesToProcess.length) {
    throw new Error('Nenhum arquivo .webp válido encontrado com o padrão <livro>-<capítulo>-<versículo>.webp.');
  }

  let totalInputBytes = 0;
  let totalOutputBytes = 0;
  let processed = 0;

  await runPool(entriesToProcess, Math.min(args.concurrency, 6), async ({ filePath, parsed }) => {
    const stat = await fs.stat(filePath);
    totalInputBytes += stat.size;
    const outFileName = parsed.filename.toLowerCase();
    const outPath = path.join(outImagesDir, outFileName);

    if (sharp) {
      const buf = await sharp(filePath)
        .resize({ width: args.maxWidth, withoutEnlargement: true })
        .webp({ quality: args.quality, effort: 5 })
        .toBuffer();
      await fs.writeFile(outPath, buf);
      totalOutputBytes += buf.length;
    } else {
      await fs.copyFile(filePath, outPath);
      totalOutputBytes += stat.size;
    }

    parsed.outFileName = outFileName;
    processed++;
    if (processed % 100 === 0 || processed === entriesToProcess.length) {
      process.stdout.write(`\rPreparadas: ${processed}/${entriesToProcess.length} (${formatMB(totalOutputBytes)})`);
    }
  });
  process.stdout.write('\n');

  for (const { parsed } of entriesToProcess) {
    if (!chapters[parsed.bookKey]) chapters[parsed.bookKey] = {};
    for (const r of parsed.ranges) {
      const chKey = String(r.chapter);
      if (!chapters[parsed.bookKey][chKey]) chapters[parsed.bookKey][chKey] = [];
      chapters[parsed.bookKey][chKey].push([parsed.outFileName, r.start, r.end, parsed.label]);
    }
  }

  // Ordena cada capítulo pelo versículo inicial
  for (const bookMap of Object.values(chapters)) {
    for (const list of Object.values(bookMap)) {
      list.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0].localeCompare(b[0]));
    }
  }

  const catalog = {
    v: 1,
    source: SOURCE_NAME,
    sourceUrl: SOURCE_URL,
    count: entriesToProcess.length,
    chapters
  };

  const catalogPath = path.join(args.output, 'catalog.json');
  const catalogJson = JSON.stringify(catalog);
  await fs.writeFile(catalogPath, catalogJson, 'utf8');

  const usedPct = (totalOutputBytes / (1024 * 1024 * 1024)) * 100;
  console.log('\n=== Resumo da preparação ===');
  console.log(`Imagens válidas:   ${entriesToProcess.length}`);
  console.log(`Ignoradas/fora:    ${unmatched.length}`);
  console.log(`Tamanho original:  ${formatMB(totalInputBytes)}`);
  console.log(`Tamanho final:     ${formatMB(totalOutputBytes)} (${usedPct.toFixed(1)}% de 1 GB)`);
  console.log(`catalog.json:      ${(Buffer.byteLength(catalogJson, 'utf8') / 1024).toFixed(1)} KB`);

  if (unmatched.length) {
    console.log('\nArquivos que não bateram no padrão (primeiros 25):');
    unmatched.slice(0, 25).forEach(name => console.log('  -', name));
    await fs.writeFile(path.join(args.output, 'unmatched.txt'), unmatched.join('\n'), 'utf8');
  }
}

async function objectExists(args, objectPath) {
  const url = `${args.supabaseUrl}/storage/v1/object/public/${encodeURIComponent(args.bucket)}/${objectPath}`;
  try {
    const res = await fetch(url, { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

async function uploadFileToSupabase(args, serviceRoleKey, localPath, objectPath, contentType, cacheControl) {
  const url = `${args.supabaseUrl}/storage/v1/object/${encodeURIComponent(args.bucket)}/${objectPath}`;
  const body = await fs.readFile(localPath);
  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': contentType,
          'x-upsert': 'true',
          'cache-control': cacheControl
        },
        body
      });
      if (res.ok) return;
      const text = await res.text().catch(() => '');
      if (attempt === maxAttempts || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        throw new Error(`HTTP ${res.status} em ${objectPath}: ${text.slice(0, 180)}`);
      }
    } catch (err) {
      if (attempt === maxAttempts) throw err;
    }
    await new Promise(r => setTimeout(r, 400 * attempt * attempt));
  }
}

async function uploadOutputToSupabase(args) {
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!serviceRoleKey) {
    throw new Error('Defina a variável de ambiente SUPABASE_SERVICE_ROLE_KEY antes de rodar com --upload.');
  }

  const imagesDir = path.join(args.output, 'images');
  const catalogPath = path.join(args.output, 'catalog.json');
  if (!existsSync(imagesDir) || !existsSync(catalogPath)) {
    throw new Error(`Pasta preparada não encontrada em ${args.output}. Rode sem --upload-only primeiro.`);
  }

  const imageFiles = (await fs.readdir(imagesDir)).filter(name => name.toLowerCase().endsWith('.webp'));
  console.log(`\nEnviando ${imageFiles.length} imagens para ${args.supabaseUrl} (bucket: ${args.bucket})...`);

  let done = 0;
  let skipped = 0;
  let failed = 0;
  const failures = [];

  await runPool(imageFiles, args.concurrency, async name => {
    const objectPath = `images/${name}`;
    try {
      if (args.skipExisting && await objectExists(args, objectPath)) {
        skipped++;
      } else {
        await uploadFileToSupabase(
          args,
          serviceRoleKey,
          path.join(imagesDir, name),
          objectPath,
          'image/webp',
          '31536000'
        );
      }
    } catch (err) {
      failed++;
      failures.push(`${name}: ${err.message}`);
    }
    done++;
    if (done % 50 === 0 || done === imageFiles.length) {
      process.stdout.write(`\rProgresso: ${done}/${imageFiles.length} (pulados: ${skipped}, falhas: ${failed})`);
    }
  });
  process.stdout.write('\n');

  if (failed > 0) {
    const logPath = path.join(args.output, 'upload-failures.txt');
    await fs.writeFile(logPath, failures.join('\n'), 'utf8');
    console.warn(`\n⚠️  ${failed} falhas registradas em ${logPath}. Rode novamente com --upload-only --skip-existing.`);
  }

  console.log('Enviando catalog.json...');
  await uploadFileToSupabase(
    args,
    serviceRoleKey,
    catalogPath,
    'catalog.json',
    'application/json; charset=utf-8',
    '3600'
  );

  console.log('\n✅ Upload concluído!');
  console.log(`Catálogo público: ${args.supabaseUrl}/storage/v1/object/public/${args.bucket}/catalog.json`);
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.uploadOnly) {
    await prepareCatalogAndImages(args);
  }
  if (args.upload) {
    await uploadOutputToSupabase(args);
  }
}

main().catch(err => {
  console.error('\n❌ Erro:', err.message);
  process.exit(1);
});
