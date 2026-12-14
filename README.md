# Denner & Nágila — Com amor e gratidão

Página de agradecimento após o casamento de 12 de dezembro de 2026.

## Página atual

- `index.html`: mensagem do casal, agradecimentos e espaço para as memórias.
- `agradecimento.css`: identidade visual responsiva, baseada no convite original.
- `agradecimento.js`: revelações suaves e ativação dos links de fotos e vídeo.
- `memorias-config.js`: configuração dos links, sem dados de convidados.

Para disponibilizar o material, preencha `albumUrl` e/ou `videoUrl` em `memorias-config.js` com a URL completa começando por `https://`. Cada botão aparece somente quando seu link estiver configurado. Enquanto isso, o cartão correspondente mostra “Em breve”. Os links não podem conter usuário ou senha.

A página de agradecimento não carrega o Supabase nem os formulários de confirmação, presentes ou recados. Nenhum registro anterior foi excluído ou alterado por esta atualização.

## Convite original preservado

A versão completa anterior foi preservada, antes da alteração, na branch:

`arquivo/convite-original-2026-12-12`

Commit original: `756a6ad80e546e696471e77e026ae1a4e8ea7b93`.

[Abrir o projeto original](https://github.com/dennercosta/convite/tree/arquivo/convite-original-2026-12-12)

Essa branch contém o HTML original, o laço, as animações, os arquivos de configuração, os módulos de confirmação/presentes/recados e as artes. Ela pode ser usada como ponto de partida de outro projeto. Os arquivos antigos também continuam na branch principal, mas não são executados pela página de agradecimento.

Antes de reutilizar em outro evento, personalize os dados, revise o `CNAME` e configure um banco próprio. Nunca copie dados de convidados ou credenciais administrativas para um novo projeto.

## Publicação

O domínio `dennerenagila.pro` continua configurado em `CNAME`. A publicação mantém o GitHub Pages existente, a partir de `main` e da raiz do repositório. Não há etapa de build.

A página funciona como documento estático mesmo sem JavaScript. Fontes do sistema substituem as fontes remotas se elas não carregarem. As animações respeitam a preferência por movimento reduzido.

