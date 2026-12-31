<p align="center"><img src="web/public/icone.svg" width="96" alt="Baú"></p>
<h1 align="center">Baú</h1>
<p align="center">Seus arquivos guardados no seu Telegram, com pastas, busca, prévia e links.<br><a href="https://bau.77-216-203-35.sslip.io">bau.77-216-203-35.sslip.io</a></p>

## O que é

Um painel de arquivos em que o depósito é um canal particular do Telegram. O servidor cifra, divide em partes e manda pelo bot do dono; o catálogo (nomes, pastas, etiquetas, versões) fica num SQLite. Um dono só, sem cadastro.

## Como guarda

| Assunto | Como é |
|---|---|
| Limite do bot | Baixa até 20 MB por arquivo, então cada parte tem 18 MiB |
| Arquivos com menos de 4 MiB | Dividem a mesma mensagem, para não gastar uma cada |
| Cifra | AES-256-GCM em blocos de 64 KB; a chave vem de `CIFRA` e não vai para o Telegram |
| Ritmo | 19 mensagens por minuto, respeitando o `retry_after` |
| Conteúdo repetido | Sobe uma vez só (SHA-256) |
| Leitura do meio | Vídeo e áudio pedem só o trecho; cache cifrado em disco |
| Catálogo | Cópia cifrada no próprio canal, com índice fixado, a cada 6 h com mudança |

O Telegram não promete espaço infinito nem durabilidade. Não deixe aqui a única cópia de algo importante.

## Pastas

- `servidor/`: Node 24 com `node:sqlite`; a única dependência é `yazl`
- `web/`: Next.js 16 exportado em arquivos, servido pelo próprio servidor. `app/(site)` e `site/` são as páginas públicas; `app/(app)` e `src/` são o painel, os links e a entrada
- `web/public/bau.mjs`: comando de terminal, servido pelo próprio site
- `testes/`: `npm test` usa um Telegram simulado; `node testes/vitrine.mjs` sobe um exemplo para olhar as telas
- `deploy/deploy.sh`: monta em outro disco (`OBRA=`), envia só o compilado e troca o contêiner na VPS (`/opt/bau`). Volta: imagem `bau:anterior`
- `deploy/ligar-bot.sh arquivo`: liga o bot sem mostrar o token na tela

## Recuperar

Senha perdida: `docker exec bau node servidor/convite.js` gera um convite novo. Servidor perdido: `CIFRA=... TOKEN=... CANAL=... node servidor/recuperar.js bau.db` traz o catálogo da mensagem fixada no canal.

## O que a 2.0 trouxe

Painel em blocos com números ao vivo, menu lateral que abre com o mouse e fixa (⌘B), busca rápida (⌘K), etiquetas e coleções, álbum por mês, tocador com fila, leitura de Markdown, CSV e zip, pedidos de arquivo por link, trazer por endereço, conferência contra a soma original, limpeza guiada, mapa de espaço, atividade com planilha, e o bot com busca, avisos e resumo da semana.

## Marca

O acento do "ú" é a tampa do baú. Roxo `#7823B1`, ouro `#FFB524`, tinta `#0B0614`. Inter e Inter Tight, com JetBrains Mono nos números. Desenhos e alternativas em `docs/marca/`, gerados por `gerar.py`. A abertura vem de `ferramentas/abertura-animada` (ficha `bau`); `/?abertura` repete.
