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

## Agenda e fichas

`/agenda/` e `/clinica/` usam o mesmo espaço de trabalho, com agenda e fichas
em edição. A agenda lê `sessions` no Firestore, filtradas desde o dia de hoje,
sem cancelamentos e sem ficha guardada. Carrega 50 de cada vez. A fisioterapeuta
vê apenas as sessões associadas ao seu UID; o admin vê todas. Não há atribuição
manual: `sessoes.fisioterapeuta` é a origem, associada a
`users/{uid}.therapistName` em cada sincronização.

Ao abrir uma sessão, o formulário fica editável de imediato, ainda sem criar
um documento. Voltar sem alterações mantém a sessão na agenda. Sair com
alterações por guardar pede confirmação. Guardar cria `clinical_forms/{sessionId}`
e marca `sessions/{sessionId}.hasForm=true` na mesma escrita atómica. A ficha
passa a «Em edição» e sai da agenda. Gravações seguintes atualizam apenas o
conteúdo e a data de edição. A atribuição é atualizada pelo servidor se mudar
na folha de origem. O navegador não pode criar marcações nem alterar a
fisioterapeuta.

O visual segue [`docs/REFERENCIA-VISUAL-VIVUS.md`](docs/REFERENCIA-VISUAL-VIVUS.md):
cartões neutros, Plus Jakarta Sans, ação verde escura e formulário com um campo
por linha no mobile. O modo `?demo=1` funciona só no servidor de desenvolvimento
com dados fictícios em memória; a versão publicada não inclui esses dados.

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
3. O servidor lê a aba `sessoes` de `VivusApp_Appgyver` de hora a hora e guarda
   marcações de hoje em diante, exceto canceladas, em `sessions` no Firestore.
   A abertura da app consulta só a primeira página de 50; não lê a Google Sheet.
4. A fisioterapeuta vê apenas sessões com o seu UID. O admin vê todas,
   incluindo as ainda sem correspondência de fisioterapeuta.
5. Sessões canceladas, antigas ou removidas saem da agenda. Quando já existe
   ficha, o vínculo da sessão fica guardado para manter o acesso clínico.

As regras em [`firestore.rules`](firestore.rules) impõem estas permissões no
servidor e permitem apenas a gravação atómica de uma ficha pela fisioterapeuta
da sessão ou pelo admin. A associação entre nome na folha e UID é feita por
`users/{uid}.therapistName` e falha quando há nomes duplicados. Nenhuma sessão
real foi importada nesta fase.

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
Depois, criar os perfis autorizados, associar cada fisioterapeuta ao nome exato
da folha e configurar `fichas-sync@fichas-vivus.iam.gserviceaccount.com` com
`roles/datastore.user` no projeto e acesso de leitura à folha de origem. A
função agendada exige o plano Blaze no Firebase; o projeto permanece no plano
Spark e não tem sincronização ativa. Existe também `syncSessionsNow`, chamada
apenas pelo admin, para a primeira importação e atualizações imediatas.
Não colocar chaves de serviço no repositório. O ID da folha fica apenas no
ambiente local da função (`functions/.env.fichas-vivus`, variável
`SOURCE_SHEET_ID`).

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
