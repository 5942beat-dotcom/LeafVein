// Verify the vocabulary against the pinned core. Only the workspace maintainer refreshes it.
// Usage: node tools/refresh-han.mjs path/to/js-tiktoken/dist/ranks/o200k_base.cjs
// The npm package is a build input only. Never execute the supplied module.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const file=new URL('../.leaf-core/workspace/estimate.js',import.meta.url);
const source=await readFile(file,'utf8');
const input=await readFile(process.argv[2],'utf8');
const ranks=JSON.parse(input.replace(/^module\.exports\s*=\s*/,'').replace(/;\s*$/,'')).bpe_ranks;
if(createHash('sha256').update(ranks).digest('hex')!=='46095c39ad133184da5315ac91dd491f39901e6d89a05f58f24717fd7cbf0523')
  throw Error('Expected o200k_base from js-tiktoken 1.0.21');
const words=ranks.split(' ').slice(2).map(s=>Buffer.from(s,'base64').toString('utf8'))
  .filter(w=>/^[\u4e00-\u9fff]{1,4}$/.test(w)).sort();
if(words.length!==5632||new Set(words).size!==words.length)throw Error('Unexpected vocabulary');
const lines=[];
for(let i=0;i<words.length;i+=24)lines.push(words.slice(i,i+24).join(' '));
const block=/\/\* HAN:BEGIN \*\/[\s\S]*?\/\* HAN:END \*\//g;
if(source.match(block)?.length!==1)throw Error('Missing or duplicate vocabulary block');
const updated=source.replace(block,()=> '/* HAN:BEGIN */\n  const data=\x60'+lines.join('\n')+'\x60;\n  /* HAN:END */');
if(updated!==source)throw Error('The verified vocabulary differs from the pinned shared core.');
