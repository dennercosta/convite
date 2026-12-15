# Memórias dos convidados

O convidado envia uma foto ou um vídeo pelo site do casamento. O arquivo fica no
Drive privado, em **Aguardando aprovação**. Nenhum envio entra automaticamente na
galeria.

## Aprovação

Abra a pasta do casamento no Drive e veja **Aguardando aprovação**. Para publicar,
mova o arquivo para **Aprovados**. Para guardar sem publicar, mova para **Não
publicar**. Nunca use o compartilhamento público do Drive para aprovar.

A galeria consulta exclusivamente a pasta Aprovados e exige a autorização de
exibição registrada no formulário. Retirar um arquivo dessa pasta impede novas
consultas ao arquivo pelo serviço; cópias já vistas ou baixadas por visitantes não
podem ser revogadas.

Não há função pública de aprovação. Os convidados não recebem acesso às pastas,
às credenciais do Google ou aos arquivos pendentes. Nome e legenda são exibidos
como texto, sem interpretar HTML.

## Limites

- Fotos: 12 MiB. Vídeos: 100 MiB. Um arquivo por envio.
- Vídeos são enviados em partes de até 4 MiB, com progresso e retomada na mesma página.
- A reprodução também carrega o vídeo em partes, somente após a aprovação.
- Limite de novos envios: 350 MiB e 100 arquivos por dia.
- Reserva total conservadora: 1,5 GiB de arquivos enviados por este serviço.
- As contagens não diminuem ao excluir ou mover arquivos. O proprietário pode
  ajustar UPLOAD_QUOTA nas propriedades do script após conferir o armazenamento.
- Vídeos são carregados apenas quando o visitante abre o registro. MOV/HEVC pode
  depender do suporte do navegador. HEIC/HEIF usa a miniatura do Drive na galeria,
  mantendo o original na pasta privada.

A proteção inclui validação da assinatura do arquivo, limites no servidor,
autorização de exibição, formulário com bilhete assinado e limite global de
armazenamento. Não é um serviço de grande escala: bloqueios do Google, limites
do Apps Script e esgotamento das cotas podem interromper os envios.

## Instalação

Os identificadores das pastas ficam exclusivamente na configuração privada do Google.
A versão de Code.gs neste repositório é um modelo: configure ROOT_FOLDER_ID,
PENDING_FOLDER_ID e APPROVED_FOLDER_ID somente no editor privado do Apps Script.

Para disponibilizar o formulário sem exigir login dos convidados, é necessário
autorizar o script e implantar como app da Web, executado pelo proprietário,
com acesso para qualquer pessoa. O Google solicita acesso ao Drive devido ao
serviço DriveApp; o código limita suas operações às pastas configuradas.
O envio de vídeos em partes usa a API do Drive por UrlFetchApp. O token OAuth e
a URL da sessão de envio permanecem exclusivamente no servidor.

O serviço público contém apenas recebimento e consulta de conteúdo aprovado.
Essa autorização não torna as pastas do Drive públicas.

Depois da implantação, testar o endereço /exec dentro da página, copiar a URL
para guestAppUrl em memorias-config.js e publicar. Até lá, a seção fica oculta,
sem botão de envio inoperante. Os links de álbum e vídeo permanecem independentes.

O convite original e os registros existentes do Supabase não são alterados.

## Verificação

O teste security-check.cjs verifica isolamento de pendentes, ausência de leitura
de arquivos arbitrários, aprovação e retirada no servidor, consentimento,
assinaturas de arquivos, bilhetes assinados, repetição de envio e cotas.
Também verifica o limite exato de 100 MiB, recusa de arquivos maiores, repetição
idempotente de partes, leituras assinadas e revogação ao retirar da pasta aprovada.

Antes de ativar, conferir também o envio real no navegador, um arquivo pendente,
uma aprovação manual, a galeria e o retorno da música após reproduzir um vídeo.

## Estado da integração

O serviço está implantado como app da Web, executado pelo proprietário, com
acesso para qualquer pessoa. Essa opção de envio sem login foi autorizada pelo
proprietário. A URL pública do serviço está em guestAppUrl; nenhum identificador
de pasta privada precisa entrar na configuração pública do site.

Foram verificados no serviço real: recebimento de JPEG e MP4 na pasta pendente,
ausência desses arquivos na galeria antes da aprovação, exibição após movê-los
para Aprovados, abertura da foto, reprodução do vídeo e pausa da música durante
o vídeo. Os dois arquivos de teste foram retirados de Aprovados e movidos para
Não publicar. A função temporária de verificação foi removida do editor e não
integrou a versão publicada.

A seleção de arquivos na interface não pôde ser concluída pela automação do
navegador: o seletor não retornou um evento de escolha de arquivo. A gravação foi
validada diretamente pela função do serviço com dois arquivos identificados de
teste. É necessário confirmar um envio pelo formulário no celular antes de
considerar essa etapa da interface validada.


## Atualização de 100 MiB — 15/12/2026

A implantação existente foi atualizada para a versão 2, preservando a mesma URL.
Um arquivo técnico de 104.857.600 bytes foi gravado no Drive real em 25 partes
de 4 MiB. O serviço rejeitou um arquivo de 100 MiB + 1 byte e impediu a leitura
do arquivo pendente. O teste foi guardado em Não publicar, fora da galeria.

Na página pública foram conferidos o limite de 100 MB, a abertura e reprodução
de um MP4 pelo novo carregamento em partes, a pausa da música durante o vídeo
e sua retomada ao fechar. O MP4 técnico foi retirado de Aprovados ao final; os
registros reais dos convidados foram preservados. A seleção e o envio pela
interface continuam sujeitos à limitação da automação descrita acima.
