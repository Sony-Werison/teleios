// Aprende os pesos entre unidades do original e palavras em português (IBM 1 + HMM, nos dois
// sentidos, com suavização de Bayes variacional) e grava as contagens onde os sentidos concordam.
// Compilar: g++ -O3 -march=native -ffast-math -pthread -o train scripts/alignment/train.cpp
// Uso: ./train corpus.txt contagens.txt
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>
using namespace std;
typedef vector<float> Vec;
struct Tok{int id,pos;};
struct Pair{vector<Tok> s,t;size_t cell;};
static const int J=8,NJ=2*J+1;            // saltos entre palavras, de -8 a +8
static const float P0=0.12f,ALPHA=0.02f;  // peso da "palavra sem par" e da suavização
static int bucket(int d){return max(-J,min(J,d))+J;}
static double digamma(double x){double r=0;while(x<6){r-=1/x;x+=1;}double f=1/(x*x);return r+log(x)-0.5/x-f*(1/12.0-f*(1/120.0-f/252.0));}
struct Model{Vec prob,null;float jump[NJ];};  // prob: P(gerada | geradora) por par; null: P(gerada | sem par)

int U,F;vector<Pair> data_;vector<int> slot,unitOf,formOf;

// Probabilidade de cada palavra gerada (M) vir de cada geradora (N). fwd: original gera português.
static void posterior(const Pair&p,const Model&m,bool fwd,bool hmm,Vec&out,Vec&nul){
  const auto&G=fwd?p.s:p.t;const auto&T=fwd?p.t:p.s;int N=G.size(),M=T.size(),S=p.s.size();
  out.assign((size_t)M*N,0);nul.assign(M,0);
  Vec e((size_t)M*N),en(M);
  for(int j=0;j<M;j++){en[j]=m.null[T[j].id]+1e-9f;for(int i=0;i<N;i++){int c=fwd?j*S+i:i*S+j;e[(size_t)j*N+i]=m.prob[slot[p.cell+c]]+1e-10f;}}
  if(!hmm){for(int j=0;j<M;j++){float z=P0*en[j];float w=(1-P0)/N;for(int i=0;i<N;i++)z+=w*e[(size_t)j*N+i];nul[j]=P0*en[j]/z;for(int i=0;i<N;i++)out[(size_t)j*N+i]=w*e[(size_t)j*N+i]/z;}return;}
  Vec tr((size_t)N*N);
  for(int i=0;i<N;i++){float z=0;for(int k=0;k<N;k++)z+=tr[(size_t)i*N+k]=m.jump[bucket(G[k].pos-G[i].pos)];for(int k=0;k<N;k++)tr[(size_t)i*N+k]*=(1-P0)/z;}
  Vec A((size_t)M*N),An((size_t)M*N),B((size_t)M*N,1.f),tmp(N);
  for(int j=0;j<M;j++){
    float*a=&A[(size_t)j*N],*an=&An[(size_t)j*N],*ej=&e[(size_t)j*N];
    if(!j)for(int i=0;i<N;i++){a[i]=(1-P0)/N;an[i]=P0/N;}
    else{float*q=&A[(size_t)(j-1)*N],*qn=&An[(size_t)(j-1)*N];fill(a,a+N,0.f);
      for(int i=0;i<N;i++){float w=q[i]+qn[i];float*r=&tr[(size_t)i*N];for(int k=0;k<N;k++)a[k]+=w*r[k];an[i]=w*P0;}}
    float z=0;for(int i=0;i<N;i++){a[i]*=ej[i];an[i]*=en[j];z+=a[i]+an[i];}
    z=1/z;for(int i=0;i<N;i++){a[i]*=z;an[i]*=z;}
  }
  for(int j=M-2;j>=0;j--){float*b=&B[(size_t)j*N],*n=&B[(size_t)(j+1)*N],*ej=&e[(size_t)(j+1)*N];
    for(int k=0;k<N;k++)tmp[k]=ej[k]*n[k];float z=0;
    for(int i=0;i<N;i++){float v=P0*en[j+1]*n[i];float*r=&tr[(size_t)i*N];for(int k=0;k<N;k++)v+=r[k]*tmp[k];b[i]=v;z+=v;}
    z=N/z;for(int i=0;i<N;i++)b[i]*=z;}
  for(int j=0;j<M;j++){float z=0;for(int i=0;i<N;i++){float x=A[(size_t)j*N+i]*B[(size_t)j*N+i],y=An[(size_t)j*N+i]*B[(size_t)j*N+i];out[(size_t)j*N+i]=x;nul[j]+=y;z+=x+y;}
    z=1/z;nul[j]*=z;for(int i=0;i<N;i++)out[(size_t)j*N+i]*=z;}
}
static int NT=max(1u,min(4u,thread::hardware_concurrency()));
static void step(Model&m,bool fwd,bool hmm){
  vector<Vec> cs(NT),ns(NT);vector<vector<double>> js(NT,vector<double>(NJ,0));int V=fwd?F:U,E=fwd?U:F;vector<thread> th;
  for(int t=0;t<NT;t++)th.emplace_back([&,t]{cs[t].assign(unitOf.size(),0);ns[t].assign(V,0);Vec o,n;
    for(size_t x=t;x<data_.size();x+=NT){auto&p=data_[x];posterior(p,m,fwd,hmm,o,n);auto&G=fwd?p.s:p.t;auto&T=fwd?p.t:p.s;int N=G.size(),S=p.s.size();
      for(size_t j=0;j<T.size();j++){ns[t][T[j].id]+=n[j];for(int i=0;i<N;i++){float v=o[j*N+i];cs[t][slot[p.cell+(fwd?j*S+i:i*S+j)]]+=v;
        // saltos esperados, aproximados pelas posições mais prováveis de palavras vizinhas
        if(hmm&&j&&v>.3f)for(int k=0;k<N;k++)if(o[(j-1)*N+k]>.3f)js[t][bucket(G[i].pos-G[k].pos)]+=v*o[(j-1)*N+k];}}}});
  for(auto&t:th)t.join();
  for(int t=1;t<NT;t++){for(size_t i=0;i<cs[0].size();i++)cs[0][i]+=cs[t][i];for(int i=0;i<V;i++)ns[0][i]+=ns[t][i];for(int i=0;i<NJ;i++)js[0][i]+=js[t][i];}
  vector<double> tot(E,0),types(E,0);auto&gen=fwd?unitOf:formOf;
  for(size_t i=0;i<gen.size();i++){tot[gen[i]]+=cs[0][i];types[gen[i]]++;}
  vector<float> lg(E);for(int i=0;i<E;i++)lg[i]=digamma(tot[i]+ALPHA*types[i]);
  for(size_t i=0;i<gen.size();i++)m.prob[i]=exp(digamma(cs[0][i]+ALPHA)-lg[gen[i]]);
  double z=0;for(float v:ns[0])z+=v+.01;for(int i=0;i<V;i++)m.null[i]=(ns[0][i]+.01)/z;
  if(hmm){z=0;for(double v:js[0])z+=v+1;for(int i=0;i<NJ;i++)m.jump[i]=(js[0][i]+1)/z;}
}
int main(int argc,char**argv){
  if(argc<3){cerr<<"uso: train corpus.txt contagens.txt\n";return 1;}
  ifstream in(argv[1]);size_t n;string line;in>>U>>F>>n;getline(in,line);size_t cells=0;
  while(getline(in,line)){Pair p;auto tab=line.find('\t');
    for(int side=0;side<2;side++){stringstream ss(side?line.substr(tab+1):line.substr(0,tab));string w;while(ss>>w){auto c=w.find(':');(side?p.t:p.s).push_back({atoi(w.c_str()),atoi(w.c_str()+c+1)});}}
    p.cell=cells;cells+=p.s.size()*p.t.size();data_.push_back(move(p));}
  slot.resize(cells);{unordered_map<long long,int> ids;ids.reserve(1<<25);
    for(auto&p:data_)for(size_t j=0;j<p.t.size();j++)for(size_t i=0;i<p.s.size();i++){long long k=(long long)p.s[i].id*F+p.t[j].id;auto r=ids.emplace(k,(int)unitOf.size());if(r.second){unitOf.push_back(p.s[i].id);formOf.push_back(p.t[j].id);}slot[p.cell+j*p.s.size()+i]=r.first->second;}}
  cerr<<data_.size()<<" versículos, "<<cells<<" células, "<<unitOf.size()<<" pares possíveis\n";
  Model m[2];
  for(int d=0;d<2;d++){m[d].prob.assign(unitOf.size(),1.f/(d?U:F));m[d].null.assign(d?U:F,1.f/(d?U:F));for(int i=0;i<NJ;i++)m[d].jump[i]=1.f/(1+abs(i-J));
    for(int k=0;k<4;k++)step(m[d],!d,false);for(int k=0;k<4;k++)step(m[d],!d,true);cerr<<"sentido "<<d+1<<" pronto\n";}
  // Contagens simétricas: média geométrica das probabilidades nos dois sentidos.
  vector<Vec> cs(NT),nf(NT),nu(NT);vector<thread> th;
  for(int t=0;t<NT;t++)th.emplace_back([&,t]{cs[t].assign(unitOf.size(),0);nf[t].assign(F,0);nu[t].assign(U,0);Vec a,an,b,bn;
    for(size_t x=t;x<data_.size();x+=NT){auto&p=data_[x];posterior(p,m[0],true,true,a,an);posterior(p,m[1],false,true,b,bn);int S=p.s.size(),T=p.t.size();
      for(int j=0;j<T;j++)nf[t][p.t[j].id]+=an[j];for(int i=0;i<S;i++)nu[t][p.s[i].id]+=bn[i];
      for(int j=0;j<T;j++)for(int i=0;i<S;i++)cs[t][slot[p.cell+j*S+i]]+=sqrt(a[(size_t)j*S+i]*b[(size_t)i*T+j]);}});
  for(auto&t:th)t.join();
  ofstream out(argv[2]);
  for(int d=0;d<2;d++){out<<"J";for(int i=0;i<NJ;i++)out<<' '<<m[d].jump[i];out<<'\n';}
  auto sum=[&](vector<Vec>&v,size_t i){float s=0;for(auto&x:v)s+=x[i];return s;};
  for(int i=0;i<U;i++)out<<"U "<<i<<' '<<sum(nu,i)<<'\n';
  for(int i=0;i<F;i++)out<<"F "<<i<<' '<<sum(nf,i)<<'\n';
  for(size_t i=0;i<unitOf.size();i++){float c=sum(cs,i);if(c>=.2f)out<<"C "<<unitOf[i]<<' '<<formOf[i]<<' '<<c<<'\n';}
}
