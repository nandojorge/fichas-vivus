# Fichas Vivus — cópia de desenvolvimento

Esta é uma cópia independente da exportação estática de `nandojorge/fichas`
(9 de abril de 2024), preparada para o endereço
`https://nandojorge.github.io/fichas-vivus/`.

## Nova app editável (em desenvolvimento)

O código editável está em [`web/`](web/). A compilação gera a agenda em
[`/agenda/`](https://nandojorge.github.io/fichas-vivus/agenda/) e o novo espaço
clínico em [`/clinica/`](https://nandojorge.github.io/fichas-vivus/clinica/).
O projeto Firebase novo é `fichas-vivus`, com Authentication (Google) e
Firestore em Madrid. A raiz do site continua a ser a exportação antiga com
dados fictícios.

## Novo espaço clínico

O espaço clínico combina os ecrãs de referência do AI Studio com a identidade
visual comum documentada em [`docs/REFERENCIA-VISUAL-VIVUS.md`](docs/REFERENCIA-VISUAL-VIVUS.md):
Plus Jakarta Sans local, fundo claro, cartões de contorno neutro, ação principal
verde escura e navegação mobile integrada no cabeçalho. Os formulários no mobile
usam um único scroll, sem ações fixas sobre os campos. O admin pode criar uma
marcação de exemplo, alterar o seu estado e atribuí-la a outra fisioterapeuta.
O fluxo permite assumir uma ficha, guardar
rascunho, fechar após validação, reabrir com motivo, marcar a visita como
terminada e arquivar. O histórico de ações é visível dentro de cada ficha.
O admin vê também o exemplo atribuído a outra fisioterapeuta; uma fisioterapeuta
vê apenas os seus exemplos. O acesso exige a mesma conta e perfil aprovados
da agenda, lidos do Firestore padrão do projeto `fichas-vivus`.

**Nesta fase, os documentos e as marcações desta área são apenas fictícios e
vivem na memória da página.** As edições desaparecem ao recarregar e não são
gravadas no Firestore, no Google Sheets nem no `localStorage`. A agenda real
em `/agenda/` continua separada e ainda não há ligação entre marcações e fichas.
As regras atuais do Firestore continuam a negar escritas feitas pelo navegador.

## Login único

[`/entrar/`](https://nandojorge.github.io/fichas-vivus/entrar/) é a página de
entrada para admin e fisioterapeutas. Aceita Google ou um link enviado para
qualquer endereço de email. [`/inicio/`](https://nandojorge.github.io/fichas-vivus/inicio/)
mostra os acessos à agenda, ao novo espaço clínico e ao protótipo antigo. Entrar com Google ou
receber um link não concede acesso: apenas um perfil `users/{uid}` com
`active: true` e `role: admin` ou `therapist` permite continuar. As contas
sem esse perfil ficam na página «Acesso por ativar», com o UID necessário
para a associação pelo administrador.

O pacote estático das fichas pede login em todas as rotas exportadas. Este
bloqueio no navegador serve apenas para a demonstração com dados fictícios:
os ficheiros estáticos de GitHub Pages continuam públicos. Dados clínicos
reais só devem entrar na app editável, através de Firebase e regras de acesso
validadas no servidor. A exportação antiga guarda alterações de teste no
`localStorage`, partilhado por contas no mesmo navegador.

Para a entrada por email funcionar no projeto Firebase, é necessário ativar
**Email/Password** e **Email link (passwordless sign-in)** em Authentication.
O domínio `nandojorge.github.io` já está autorizado para Authentication.

Fluxo previsto:

1. A fisioterapeuta entra com Google ou um link enviado para o seu email.
2. O seu perfil `users/{uid}` define se está ativa e se é `therapist` ou `admin`.
3. O servidor lê a aba `sessoes` da VivusApp 26 de hora a hora e guarda apenas
   marcações futuras em `sessions` no Firestore. A abertura da app consulta só
   a primeira página de 50 sessões; não lê a Google Sheet.
4. A fisioterapeuta vê apenas sessões com o seu UID. O admin vê todas,
   incluindo as ainda sem correspondência de fisioterapeuta.
5. Cancelamentos continuam visíveis com o respetivo estado. Sessões antigas ou
   removidas da origem são apagadas do espelho na sincronização seguinte.

As regras em [`firestore.rules`](firestore.rules) impõem estas permissões no
servidor e negam todas as escritas do navegador. A associação entre nome na
folha e UID é feita por `users/{uid}.therapistName` e falha quando há nomes
duplicados. Nenhuma sessão real foi importada nesta fase.

### Teste local

```sh
cd web
npm ci
npm run dev
npm run build # gera agenda/, access/ e clinica/
```

Abra `http://127.0.0.1:5173/?demo=1&role=admin` para dados fictícios do admin
ou `?demo=1&role=therapist` para a vista filtrada. O modo demonstrativo só
existe no servidor de desenvolvimento, não na compilação publicada.
Para o novo espaço clínico, abra
`http://127.0.0.1:5173/clinical.html?demo=1&role=admin` ou troque o papel para
`therapist`.

```sh
cd functions
npm ci
npm test
npm run check
# Requer Java 21 e o emulador Firebase disponível:
npm run test:rules
```

### Ativação pendente

Antes de importar dados reais, é preciso validar o login e as regras de
segurança com contas de teste. Os testes locais das regras, com perfis
fictícios, estão em [`functions/test/firestore.rules.test.js`](functions/test/firestore.rules.test.js).
Depois, criar os perfis autorizados, associar cada
fisioterapeuta ao nome exato da folha e configurar uma conta de serviço com
acesso apenas de leitura à folha. A função agendada exige o plano Blaze no
Firebase; o projeto permanece no plano Spark e não tem sincronização ativa.
Não colocar chaves de serviço no repositório. O ID da folha é configurado
apenas no ambiente da função (`functions/.env`, variável `SOURCE_SHEET_ID`).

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
