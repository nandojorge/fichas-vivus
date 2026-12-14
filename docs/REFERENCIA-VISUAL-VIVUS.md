# Referência visual comum às apps Vivus

Fonte local: `~/Documents/Apps/crm vj/crm-vj-release-1.4.61/DESIGN.md`, sobretudo «Norma visual atual» e as secções «Referência atual» no fim do documento. A fonte pode evoluir; confirmar a versão antes de uma revisão visual extensa.

Esta referência orienta a apresentação da Fichas Vivus e das outras apps Vivus. Cada app conserva os seus dados, permissões, campos, estados e ações. As especificações de negócio do CRM não são regras da Fichas Vivus. O protótipo do AI Studio próprio da Fichas Vivus pode servir de referência para os seus ecrãs, dentro da identidade visual comum.

## Identidade partilhada

- Usar o logótipo oficial da marca aplicável à app. Não redesenhar a marca com letras, pontos ou símbolos improvisados, nem duplicar logótipos próximos.
- Usar Plus Jakarta Sans para a hierarquia de texto e algarismos tabulares para datas, horas e valores.
- Fundo de trabalho `#fafbfc`, superfícies brancas, títulos `#0f172a`, texto secundário `#64748b` e metadados `#94a3b8`.
- Ação principal verde escuro `#0a382e`, com uma ação principal por contexto. Sucesso e foco usam verde `#0d7a57`; atraso e erro usam vermelho acompanhado de texto.
- Cartões brancos com contorno neutro `#e2e8f0`, raio próximo de 16 px e sombra discreta. Controlos com raio de 10 a 12 px. **Nunca usar faixas, barras ou bordos coloridos na lateral dos cartões.** Distinguir tipos e estados por texto, ícones e etiquetas dentro do cartão.
- Ícones de linha fina, tamanho e alinhamento consistentes. Estados não dependem apenas da cor.

## Composição e mobile

- Cabeçalho branco e compacto. Título, descrição/contagem, pesquisa, filtros e ação principal seguem a mesma hierarquia em cada ecrã.
- No mobile, usar cartões empilhados, com nome e estado legíveis sem expandir. Metadados ficam em linhas secundárias; ações permanecem junto do respetivo conteúdo.
- Em formulários mobile e tablet, usar um campo por linha, salvo opções curtas que caibam realmente lado a lado. Nenhum campo, seletor ou botão pode ficar cortado ou provocar scroll horizontal.
- Alvos de toque de pelo menos 44 × 44 px, foco visível para teclado e estados de carregamento, vazio e erro legíveis.
- Verificar pelo menos 320, 390, 768 e 1280 px, incluindo texto longo, teclado aberto e formulários. Corrigir sobreposições e overflow antes de publicar.
- Nas secções mais recentes do `DESIGN.md`, o mobile usa um único scroll vertical em páginas e painéis de ecrã inteiro. Respeitar essa orientação ao rever ecrãs existentes.

Instruções explícitas do utilizador para uma app concreta têm prioridade sobre esta síntese. Antes de alterar a apresentação, conferir também o documento de origem e o ecrã de referência correspondente.

Na Fichas Vivus, a aplicação usa `web/src/assets/logo-vivus.png` como símbolo de VivusFisio. O `favicon.svg` do CRM VJ representa essa aplicação e não deve ser copiado para a Fichas Vivus.
