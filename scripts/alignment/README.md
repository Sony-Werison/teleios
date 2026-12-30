# Tabelas de pares do original

`assets/original-alignment/hebrew.json` e `greek.json` guardam, para cada lema, com que frequência cada palavra portuguesa o traduz. São contagens; nenhum versículo é copiado.

Para refazer (cerca de 3 minutos, 8 GB de memória):

```sh
git clone --depth 1 https://github.com/openscriptures/morphhb /tmp/hb
git clone --depth 1 https://github.com/morphgnt/sblgnt /tmp/gnt
git clone --depth 1 https://github.com/damarals/biblias /tmp/biblias
node scripts/alignment/corpus.cjs /tmp/hb /tmp/gnt /tmp/biblias /tmp/corpus
g++ -O3 -march=native -ffast-math -pthread -o /tmp/train scripts/alignment/train.cpp
for lang in hebrew greek; do
  /tmp/train /tmp/corpus/$lang.txt /tmp/corpus/$lang.cnt
  node scripts/alignment/pack.cjs /tmp/corpus/$lang.vocab.json /tmp/corpus/$lang.cnt assets/original-alignment/$lang.json
done
```

Se mudar `tokenizePortuguese`, `normalizePortuguese` ou `originalUnits` em `original-alignment.js`, refaça as tabelas. Para medir sem viés, deixe uma versão de fora (último argumento do `corpus.cjs`, ex.: `ARA`) e compare com uma edição dela que tenha números de Strong.
