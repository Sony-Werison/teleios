// O lado do app na janela com abas (tabs.js): conta onde está, volta ao lugar guardado e abre itens em outra aba.
// Fora dela, `pane` é null e só `followOtherWindows` tem efeito.
import {isCloudKey,isShardKey} from './cloud-codec.js';

export const pane=globalThis.teleiosPane||null;
const PREFERENCE_KEY='teleios-abas';

export const tabsWanted=()=>{try{return localStorage.getItem(PREFERENCE_KEY)!=='off'}catch{return false}};
/** Liga ou desliga as abas neste aparelho e recarrega a janela. */
export function setTabsWanted(on){
  try{if(on)localStorage.removeItem(PREFERENCE_KEY);else localStorage.setItem(PREFERENCE_KEY,'off')}catch{return}
  if(pane)pane.host.reload();else location.reload();
}

/**
 * As janelas e abas deste aparelho dividem o localStorage, mas cada uma tem a sua cópia em memória.
 * O que outra gravou chega aqui como chega o que vem de outro aparelho. Uma aba escondida espera um pouco para juntar
 * várias mudanças em uma só, e se atualiza antes de aparecer ou de gravar qualquer coisa.
 */
export function followOtherWindows(ignored=[]){
  const waiting=new Set();let timer=0;
  const drain=()=>{
    clearTimeout(timer);timer=0;
    const keys=[...waiting];waiting.clear();
    for(const key of keys)window.dispatchEvent(new CustomEvent('teleios:cloud-update',{detail:{key,source:'window'}}));
  };
  window.addEventListener('storage',event=>{
    const key=event.key;
    if(event.storageArea!==localStorage||!key||!isCloudKey(key)||isShardKey(key)||ignored.includes(key))return;
    waiting.add(key);
    if(document.hidden)timer||=setTimeout(drain,1500);else drain();
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&waiting.size)drain()});
  // Registrado antes dos ouvintes que gravam: eles partem do que as outras já guardaram.
  window.addEventListener('teleios:flush-edits',()=>{if(waiting.size)drain()});
}

/** `where`: a página de um elemento, ou null se ele não leva a uma. `info` dá título e ícone de uma página. */
export function connectPane({current,info,where,leave}){
  if(!pane)return {sync(){}};
  const {host,id}=pane;let timer=0,last='';
  const send=()=>{
    timer=0;const place=current();if(!place)return;
    const next={place,...info(place)},text=JSON.stringify(next);
    if(text===last)return;
    last=text;host.changed(id,next);
  };
  // A aba some da tela antes de fechar; o que falta gravar e enviar sai agora.
  pane.leave=leave;
  const targetOf=event=>{const place=event.target instanceof Element&&!event.target.closest('dialog,[contenteditable="true"],input,textarea')?where(event.target):null;return place};
  const intercept=event=>{
    if(event.type==='click'?!(event.ctrlKey||event.metaKey)||event.button!==0:event.button!==1)return;
    const place=targetOf(event);if(!place)return;
    event.preventDefault();event.stopImmediatePropagation();
    host.open(place,{from:id,...info(place)});
  };
  window.addEventListener('click',intercept,true);window.addEventListener('auxclick',intercept,true);
  // Sem isto o botão do meio liga a rolagem automática.
  window.addEventListener('mousedown',event=>{if(event.button===1&&targetOf(event))event.preventDefault()},true);
  document.addEventListener('contextmenu',event=>{
    if(event.defaultPrevented)return;
    const place=targetOf(event);if(!place)return;
    event.preventDefault();host.menu(id,event.clientX,event.clientY,place,info(place));
  });
  return {sync(){timer||=setTimeout(send,60)}};
}
