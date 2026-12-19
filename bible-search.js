import {bibleReferenceBooks} from './bible-reference.js';

const TOKEN_RE=/[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*/gu;
const BOOK_BY_ID=new Map(bibleReferenceBooks.map(book=>[normalizeToken(book.id),book]));
const BOOK_BY_NAME=new Map(bibleReferenceBooks.map(book=>[normalizeToken(book.name),book]));

export function normalizeToken(value,ignoreAccents=true){
  const str=String(value||'');
  if(!ignoreAccents)return str;
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}

function escapeRegExp(value){
  return String(value).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
}

function tokenize(text,ignoreAccents){
  const tokens=[];
  const source=String(text||'');
  for(const match of source.matchAll(TOKEN_RE)){
    const raw=match[0];
    tokens.push({
      raw,
      norm:normalizeToken(raw,ignoreAccents),
      start:match.index,
      end:match.index+raw.length
    });
  }
  return tokens;
}

function splitTerms(raw,matchType){
  const cleaned=String(raw||'').trim();
  if(!cleaned)return [];
  if(matchType==='exact')return [cleaned];
  if(cleaned.includes(','))return cleaned.split(',').map(item=>item.trim()).filter(Boolean);
  return cleaned.split(/\s+/).filter(Boolean);
}

function matchSingleToken(tokenNorm,termNorm,matchType){
  if(!termNorm)return false;
  if(matchType==='prefix')return tokenNorm.startsWith(termNorm);
  if(matchType==='prefixOne')return tokenNorm.length===termNorm.length+1&&tokenNorm.startsWith(termNorm);
  if(matchType==='suffix')return tokenNorm.endsWith(termNorm);
  if(matchType==='contains')return tokenNorm.includes(termNorm);
  return tokenNorm===termNorm;
}

function findTermOccurrences(text,tokens,term,matchType,ignoreAccents){
  const trimmed=String(term||'').trim();
  if(!trimmed)return [];
  const occurrences=[];

  if(matchType==='exact'){
    const normSource=normalizeToken(text,ignoreAccents);
    const normPhrase=normalizeToken(trimmed,ignoreAccents);
    if(!normPhrase)return [];
    // If ignoring accents, build mapping only when lengths differ; NFD stripping
    // can shift indices on composed characters, so match via regex when exact tokens exist.
    const phraseTokens=tokenize(trimmed,ignoreAccents).map(item=>item.norm);
    if(phraseTokens.length>0){
      for(let i=0;i<=tokens.length-phraseTokens.length;i++){
        let ok=true;
        for(let j=0;j<phraseTokens.length;j++){
          if(tokens[i+j].norm!==phraseTokens[j]){ok=false;break}
        }
        if(ok){
          const first=tokens[i],last=tokens[i+phraseTokens.length-1];
          occurrences.push({
            start:first.start,
            end:last.end,
            tokenStart:i,
            tokenEnd:i+phraseTokens.length-1
          });
        }
      }
      if(occurrences.length||phraseTokens.length>1)return occurrences;
    }
    let idx=0;
    while((idx=normSource.indexOf(normPhrase,idx))!==-1){
      occurrences.push({start:idx,end:idx+normPhrase.length,tokenStart:0,tokenEnd:0});
      idx+=Math.max(1,normPhrase.length);
    }
    return occurrences;
  }

  const termNorm=normalizeToken(trimmed,ignoreAccents);
  if(!termNorm)return [];
  const subTokens=tokenize(trimmed,ignoreAccents).map(item=>item.norm);
  if(subTokens.length>1&&matchType==='whole'){
    return findTermOccurrences(text,tokens,trimmed,'exact',ignoreAccents);
  }
  for(let i=0;i<tokens.length;i++){
    if(matchSingleToken(tokens[i].norm,termNorm,matchType)){
      occurrences.push({
        start:tokens[i].start,
        end:tokens[i].end,
        tokenStart:i,
        tokenEnd:i
      });
    }
  }
  return occurrences;
}

function mergeRanges(ranges){
  if(!ranges.length)return [];
  const sorted=[...ranges].sort((a,b)=>a.start-b.start||a.end-b.end);
  const merged=[{start:sorted[0].start,end:sorted[0].end}];
  for(let i=1;i<sorted.length;i++){
    const prev=merged[merged.length-1],cur=sorted[i];
    if(cur.start<=prev.end)prev.end=Math.max(prev.end,cur.end);
    else merged.push({start:cur.start,end:cur.end});
  }
  return merged;
}

function resolveBookMeta(book){
  const byId=BOOK_BY_ID.get(normalizeToken(book.id));
  if(byId)return byId;
  const byName=BOOK_BY_NAME.get(normalizeToken(book.name));
  if(byName)return byName;
  const normalizedName=normalizeToken(book.name);
  for(const ref of bibleReferenceBooks){
    if(normalizeToken(ref.name)===normalizedName)return ref;
    if((ref.altNames||[]).some(alt=>normalizeToken(alt)===normalizedName))return ref;
  }
  return null;
}

function isBookInScope(bookMeta,book,scope){
  if(!scope||scope.kind==='all')return true;
  if(scope.kind==='ot')return bookMeta?bookMeta.num<=39:true;
  if(scope.kind==='nt')return bookMeta?bookMeta.num>=40:true;
  const target=normalizeToken(scope.bookId||'');
  if(!target)return true;
  const matchesId=normalizeToken(book.id)===target||normalizeToken(bookMeta?.id||'')===target;
  const matchesName=normalizeToken(book.name)===target||normalizeToken(bookMeta?.name||'')===target;
  return matchesId||matchesName;
}

function isChapterInScope(chapterNum,scope){
  if(!scope)return true;
  if(scope.kind==='chapter')return chapterNum===Number(scope.startChapter||1);
  if(scope.kind==='range'){
    const start=Math.max(1,Number(scope.startChapter)||1);
    const end=Math.max(start,Number(scope.endChapter)||start);
    return chapterNum>=start&&chapterNum<=end;
  }
  return true;
}

function evaluateGroup(text,tokens,mode,matchType,rawText,ignoreAccents){
  const terms=splitTerms(rawText,matchType);
  if(!terms.length)return {matched:true,ranges:[],active:false};
  const ranges=[];
  let hits=0;
  for(const term of terms){
    const occ=findTermOccurrences(text,tokens,term,matchType,ignoreAccents);
    if(occ.length){
      hits++;
      if(mode!=='not')for(const item of occ)ranges.push({start:item.start,end:item.end});
    }
  }
  if(mode==='not')return {matched:hits===0,ranges:[],active:true};
  if(mode==='any'||matchType==='exact')return {matched:hits>0,ranges,active:true};
  return {matched:hits===terms.length,ranges,active:true};
}

function checkProximitySameUnit(occA,occB,relation,distance){
  const maxDist=Math.max(0,Number(distance)||0);
  for(const a of occA){
    for(const b of occB){
      if(a.tokenStart===b.tokenStart&&a.tokenEnd===b.tokenEnd)continue;
      if(relation==='before'){
        const gap=b.tokenStart-a.tokenEnd;
        if(gap>=1&&gap<=maxDist)return true;
      }else if(relation==='after'){
        const gap=a.tokenStart-b.tokenEnd;
        if(gap>=1&&gap<=maxDist)return true;
      }else{
        const gap=a.tokenEnd<b.tokenStart?b.tokenStart-a.tokenEnd:b.tokenEnd<a.tokenStart?a.tokenStart-b.tokenEnd:0;
        if(gap<=maxDist)return true;
      }
    }
  }
  return false;
}

function matchCriteriaToMode(criteria){
  if(criteria==='any')return {mode:'any',matchType:'whole'};
  if(criteria==='exact')return {mode:'exact',matchType:'exact'};
  if(criteria==='prefix')return {mode:'all',matchType:'prefix'};
  if(criteria==='prefixOne')return {mode:'all',matchType:'prefixOne'};
  if(criteria==='suffix')return {mode:'all',matchType:'suffix'};
  if(criteria==='contains')return {mode:'all',matchType:'contains'};
  return {mode:'all',matchType:'whole'};
}

export function buildSearchSummary(query){
  const parts=[];
  const qText=String(query.query||'').trim();
  const criteriaLabels={
    all:'Todas as palavras',
    any:'Qualquer palavra',
    exact:'Frase exata',
    prefix:'Começa com',
    prefixOne:'Começa com + 1 letra',
    suffix:'Termina com',
    contains:'Contém'
  };
  if(qText)parts.push(`${criteriaLabels[query.criteria]||'Busca'}: “${qText}”`);
  for(const rule of query.rules||[]){
    const txt=String(rule.text||'').trim();
    if(!txt)continue;
    const prefix=rule.mode==='not'?'Sem':rule.mode==='any'?'Com uma de':'Com';
    parts.push(`${prefix} “${txt}”`);
  }
  if(String(query.exclude||'').trim())parts.push(`Sem “${query.exclude.trim()}”`);
  if(query.proximity?.enabled&&query.proximity.termA?.trim()&&query.proximity.termB?.trim()){
    const rel=query.proximity.relation==='before'?'antes de':query.proximity.relation==='after'?'depois de':'perto de';
    const unit=query.proximity.unit==='verses'?'versículo(s)':'palavra(s)';
    parts.push(`“${query.proximity.termA.trim()}” ${rel} “${query.proximity.termB.trim()}” (≤ ${query.proximity.distance} ${unit})`);
  }
  const scope=query.scope;
  if(scope?.kind==='ot')parts.push('Antigo Testamento');
  else if(scope?.kind==='nt')parts.push('Novo Testamento');
  else if(scope?.kind==='chapter'&&scope.bookLabel)parts.push(`${scope.bookLabel} ${scope.startChapter}`);
  else if(scope?.kind==='book'&&scope.bookLabel)parts.push(scope.bookLabel);
  else if(scope?.kind==='range'&&scope.bookLabel)parts.push(`${scope.bookLabel} ${scope.startChapter}–${scope.endChapter}`);
  return parts.join(' · ');
}

export function hasSearchInput(query){
  if(String(query?.query||'').trim())return true;
  if(String(query?.exclude||'').trim())return true;
  if((query?.rules||[]).some(rule=>String(rule?.text||'').trim()))return true;
  if(query?.proximity?.enabled&&String(query.proximity.termA||'').trim()&&String(query.proximity.termB||'').trim())return true;
  return false;
}

export function searchInstalledBibles(bibles,query,options={}){
  const maxResults=Number(options.maxResults)||600;
  const ignoreAccents=query.ignoreAccents!==false;
  const {mode:mainMode,matchType:mainMatchType}=matchCriteriaToMode(query.criteria||'all');
  const mainQuery=String(query.query||'').trim();
  const excludeQuery=String(query.exclude||'').trim();
  const rules=(query.rules||[]).filter(rule=>String(rule?.text||'').trim());
  const prox=query.proximity?.enabled&&String(query.proximity.termA||'').trim()&&String(query.proximity.termB||'').trim()
    ?{
      termA:query.proximity.termA.trim(),
      termB:query.proximity.termB.trim(),
      matchA:query.proximity.matchA||'whole',
      matchB:query.proximity.matchB||'whole',
      relation:query.proximity.relation||'near',
      distance:Math.max(1,Number(query.proximity.distance)||5),
      unit:query.proximity.unit==='verses'?'verses':'words'
    }
    :null;
  const chapterUnit=query.unit==='chapter'||prox?.unit==='verses';
  const scope=query.scope||{kind:'all'};
  const versionSet=Array.isArray(query.versionIds)&&query.versionIds.length
    ?new Set(query.versionIds.map(id=>String(id).toLowerCase()))
    :null;

  const matches=[];
  let totalMatches=0;

  for(const bible of bibles||[]){
    const versionId=String(bible.id||'').toLowerCase();
    if(versionSet&&!versionSet.has(versionId))continue;
    const versionCode=String(bible.abbreviation||bible.id||'').toUpperCase();
    const versionLabel=bible.name?`${versionCode} - ${bible.name}`:versionCode;

    for(const book of bible.books||[]){
      const bookMeta=resolveBookMeta(book);
      if(!isBookInScope(bookMeta,book,scope))continue;
      const bookId=String(bookMeta?.id||book.id||'').toLowerCase();
      const bookName=String(bookMeta?.name||book.name||book.id||'');

      for(const chapter of book.chapters||[]){
        const chapterNum=Number(chapter.number);
        if(!isChapterInScope(chapterNum,scope))continue;
        const verses=chapter.verses||[];
        if(!verses.length)continue;

        if(!chapterUnit){
          for(const verse of verses){
            const text=String(verse.text||'');
            if(!text)continue;
            const tokens=tokenize(text,ignoreAccents);
            const ranges=[];

            if(mainQuery){
              const res=evaluateGroup(text,tokens,mainMode,mainMatchType,mainQuery,ignoreAccents);
              if(!res.matched)continue;
              ranges.push(...res.ranges);
            }
            if(excludeQuery){
              const res=evaluateGroup(text,tokens,'not','whole',excludeQuery,ignoreAccents);
              if(!res.matched)continue;
            }
            let rulesOk=true;
            for(const rule of rules){
              const res=evaluateGroup(text,tokens,rule.mode||'all',rule.match||'whole',rule.text,ignoreAccents);
              if(!res.matched){rulesOk=false;break}
              ranges.push(...res.ranges);
            }
            if(!rulesOk)continue;

            if(prox){
              const occA=findTermOccurrences(text,tokens,prox.termA,prox.matchA,ignoreAccents);
              const occB=findTermOccurrences(text,tokens,prox.termB,prox.matchB,ignoreAccents);
              if(!occA.length||!occB.length)continue;
              if(!checkProximitySameUnit(occA,occB,prox.relation,prox.distance))continue;
              for(const o of occA)ranges.push({start:o.start,end:o.end});
              for(const o of occB)ranges.push({start:o.start,end:o.end});
            }

            totalMatches++;
            if(matches.length<maxResults){
              matches.push({
                versionId,
                version:`offline:${versionId}`,
                versionCode,
                versionLabel,
                bookId,
                bookName,
                chapter:chapterNum,
                verse:Number(verse.number),
                text,
                highlights:mergeRanges(ranges)
              });
            }
          }
        }else{
          // Chapter-level search or cross-verse proximity within the same chapter.
          const prepared=verses.map(verse=>{
            const text=String(verse.text||'');
            return {
              verse:Number(verse.number),
              text,
              tokens:tokenize(text,ignoreAccents),
              ranges:[]
            };
          }).filter(item=>item.text);
          if(!prepared.length)continue;

          // Build combined chapter text checks for AND/OR/NOT across chapter.
          const fullText=prepared.map(item=>item.text).join(' ');
          const fullTokens=tokenize(fullText,ignoreAccents);
          if(mainQuery){
            const res=evaluateGroup(fullText,fullTokens,mainMode,mainMatchType,mainQuery,ignoreAccents);
            if(!res.matched)continue;
          }
          if(excludeQuery){
            const res=evaluateGroup(fullText,fullTokens,'not','whole',excludeQuery,ignoreAccents);
            if(!res.matched)continue;
          }
          let rulesOk=true;
          for(const rule of rules){
            const res=evaluateGroup(fullText,fullTokens,rule.mode||'all',rule.match||'whole',rule.text,ignoreAccents);
            if(!res.matched){rulesOk=false;break}
          }
          if(!rulesOk)continue;

          const matchedVerses=new Set();
          if(prox&&prox.unit==='verses'){
            const listA=[],listB=[];
            for(const item of prepared){
              const occA=findTermOccurrences(item.text,item.tokens,prox.termA,prox.matchA,ignoreAccents);
              const occB=findTermOccurrences(item.text,item.tokens,prox.termB,prox.matchB,ignoreAccents);
              if(occA.length)listA.push({item,occ:occA});
              if(occB.length)listB.push({item,occ:occB});
            }
            if(!listA.length||!listB.length)continue;
            let foundPair=false;
            for(const a of listA){
              for(const b of listB){
                const vDiff=b.item.verse-a.item.verse;
                let ok=false;
                if(prox.relation==='before'){
                  if(vDiff>0&&vDiff<=prox.distance)ok=true;
                  else if(vDiff===0)ok=checkProximitySameUnit(a.occ,b.occ,'before',9999);
                }else if(prox.relation==='after'){
                  if(vDiff<0&&Math.abs(vDiff)<=prox.distance)ok=true;
                  else if(vDiff===0)ok=checkProximitySameUnit(a.occ,b.occ,'after',9999);
                }else{
                  if(Math.abs(vDiff)<=prox.distance)ok=true;
                }
                if(ok){
                  foundPair=true;
                  matchedVerses.add(a.item.verse);
                  matchedVerses.add(b.item.verse);
                  for(const o of a.occ)a.item.ranges.push({start:o.start,end:o.end});
                  for(const o of b.occ)b.item.ranges.push({start:o.start,end:o.end});
                }
              }
            }
            if(!foundPair)continue;
          }else if(prox){
            let foundProx=false;
            for(const item of prepared){
              const occA=findTermOccurrences(item.text,item.tokens,prox.termA,prox.matchA,ignoreAccents);
              const occB=findTermOccurrences(item.text,item.tokens,prox.termB,prox.matchB,ignoreAccents);
              if(occA.length&&occB.length&&checkProximitySameUnit(occA,occB,prox.relation,prox.distance)){
                foundProx=true;
                matchedVerses.add(item.verse);
                for(const o of occA)item.ranges.push({start:o.start,end:o.end});
                for(const o of occB)item.ranges.push({start:o.start,end:o.end});
              }
            }
            if(!foundProx)continue;
          }

          for(const item of prepared){
            const terms=mainQuery?splitTerms(mainQuery,mainMatchType):[];
            for(const term of terms){
              const occ=findTermOccurrences(item.text,item.tokens,term,mainMatchType,ignoreAccents);
              if(occ.length){
                matchedVerses.add(item.verse);
                for(const o of occ)item.ranges.push({start:o.start,end:o.end});
              }
            }
            for(const rule of rules){
              if(rule.mode==='not')continue;
              for(const term of splitTerms(rule.text,rule.match||'whole')){
                const occ=findTermOccurrences(item.text,item.tokens,term,rule.match||'whole',ignoreAccents);
                if(occ.length){
                  matchedVerses.add(item.verse);
                  for(const o of occ)item.ranges.push({start:o.start,end:o.end});
                }
              }
            }
          }

          for(const item of prepared){
            if(!matchedVerses.has(item.verse))continue;
            totalMatches++;
            if(matches.length<maxResults){
              matches.push({
                versionId,
                version:`offline:${versionId}`,
                versionCode,
                versionLabel,
                bookId,
                bookName,
                chapter:chapterNum,
                verse:item.verse,
                text:item.text,
                highlights:mergeRanges(item.ranges)
              });
            }
          }
        }
      }
    }
  }

  return {
    totalMatches,
    truncated:totalMatches>matches.length,
    matches,
    summary:buildSearchSummary(query)
  };
}

export function appendHighlightedVerse(container,text,highlights=[]){
  const str=String(text||'');
  container.replaceChildren();
  if(!highlights?.length){
    container.append(document.createTextNode(str));
    return;
  }
  let cursor=0;
  for(const range of mergeRanges(highlights)){
    const start=Math.max(0,Math.min(str.length,range.start));
    const end=Math.max(start,Math.min(str.length,range.end));
    if(start>cursor)container.append(document.createTextNode(str.slice(cursor,start)));
    if(end>start){
      const mark=document.createElement('mark');
      mark.className='bible-search-hit';
      mark.textContent=str.slice(start,end);
      container.append(mark);
    }
    cursor=end;
  }
  if(cursor<str.length)container.append(document.createTextNode(str.slice(cursor)));
}

export function regexEscapeHelper(str){
  return escapeRegExp(str);
}
