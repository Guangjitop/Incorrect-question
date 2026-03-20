const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'pages');
const compRoot = path.join(__dirname, '..', 'components');

const pagesToCreate = [
  'mistake/list',
  'mistake/detail',
  'upload/index',
  'upload/edit',
  'upload/ocr'
];

const compsToCreate = [
  'filter-drawer',
  'batch-toolbar',
  'mistake-card',
  'empty-state'
];

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// Create Pages
pagesToCreate.forEach(p => {
  const pageDir = path.join(root, p);
  ensureDir(pageDir);
  
  const jsContent = `Page({\n  data: {},\n  onLoad(options) {}\n});`;
  const jsonContent = `{\n  "usingComponents": {}\n}`;
  const wxmlContent = `<view class="page-${p.replace('/', '-')}"></view>`;
  const wxssContent = `/* pageStyles */`;
  
  const base = path.join(pageDir, 'index');
  if(!fs.existsSync(base + '.js')) fs.writeFileSync(base + '.js', jsContent);
  if(!fs.existsSync(base + '.json')) fs.writeFileSync(base + '.json', jsonContent);
  if(!fs.existsSync(base + '.wxml')) fs.writeFileSync(base + '.wxml', wxmlContent);
  if(!fs.existsSync(base + '.wxss')) fs.writeFileSync(base + '.wxss', wxssContent);
});

// Create Components
compsToCreate.forEach(c => {
  const compDir = path.join(compRoot, c);
  ensureDir(compDir);
  
  const jsContent = `Component({\n  properties: {},\n  data: {},\n  methods: {}\n});`;
  const jsonContent = `{\n  "component": true,\n  "usingComponents": {}\n}`;
  const wxmlContent = `<view class="comp-${c}"></view>`;
  const wxssContent = `/* compStyles */`;
  
  const base = path.join(compDir, 'index');
  if(!fs.existsSync(base + '.js')) fs.writeFileSync(base + '.js', jsContent);
  if(!fs.existsSync(base + '.json')) fs.writeFileSync(base + '.json', jsonContent);
  if(!fs.existsSync(base + '.wxml')) fs.writeFileSync(base + '.wxml', wxmlContent);
  if(!fs.existsSync(base + '.wxss')) fs.writeFileSync(base + '.wxss', wxssContent);
});

console.log('Scaffolding generated successfully.');
