# Fichas Vivus — cópia de desenvolvimento

Esta é uma cópia independente da exportação estática de `nandojorge/fichas`
(9 de abril de 2024), preparada para o endereço
`https://nandojorge.github.io/fichas-vivus/`.

## Dados de teste

As três ligações à Sheety foram substituídas por um adaptador local em
[`mock-api.js`](mock-api.js). As marcações e fichas iniciais são fictícias.
Criação e edição ficam guardadas apenas no `localStorage` do navegador.
Não há sincronização entre dispositivos, utilizadores ou navegadores.
O pedido de perfil do runtime antigo também recebe uma resposta fictícia.

Para limpar os dados de teste, apague os dados do site no navegador.

## Pré-visualização local

Sirva esta pasta sob o prefixo `/fichas-vivus/`, como acontece no GitHub Pages:

```sh
mkdir -p /tmp/fichas-vivus-preview
ln -sfn "$PWD" /tmp/fichas-vivus-preview/fichas-vivus
python3 -m http.server 4174 --directory /tmp/fichas-vivus-preview
```

Abra `http://localhost:4174/fichas-vivus/`.

Antes de publicar, execute:

```sh
python3 scripts/verify_release.py
node --check mock-api.js
node --check _next/static/chunks/pages/_app-7285898dfc491f5c.js
```

## Limite da exportação

O repositório original contém apenas HTML e JavaScript compilado de SAP Build
Apps/AppGyver. Esta cópia serve como ponto de partida visual e funcional para
testes isolados. Para desenvolver novas funcionalidades de forma sustentável,
é preciso obter o projeto original editável ou reconstruir a app com código
fonte próprio. As alterações diretas ao pacote compilado devem ser pontuais.

Os scripts em `scripts/` documentam a remoção dos exemplos incorporados na
exportação e a troca das ligações de dados caso seja necessária uma nova cópia.
