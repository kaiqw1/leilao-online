# 🔨 Leilão Online (OBS / Discord + Celular)

Sistema de leilão em tempo real inspirado no formato de vídeo *"Monte seu Canal do YouTube"*, com:
- **Overlay para OBS / Discord** (fundo transparente, estúdio escuro ou Chroma Key Azul/Magenta)
- **Painel do Host** com controle manual de itens, saldos, ordem das câmeras e botão **"Bater o Martelo (Vendido!)"**
- **Controle pelo Celular** para os amigos darem lances em tempo real (com QR Code e botões rápidos `+1`, `+2`, `+5`, `ALL-IN`)

---

## 🚀 Como rodar no seu PC

1. Certifique-se de ter o **Node.js (LTS)** instalado: https://nodejs.org/
2. Abra o terminal na pasta `leilao-online` e execute:

```bash
npm install
npm start
```

3. Acesse no navegador:
   - **Painel do Host:** `http://localhost:3000/host`
   - **Overlay (OBS / Discord):** copie o link direto pelo botão **🎬 Links do Overlay** no Painel do Host
   - **Jogadores (Celular):** envie o link ou mostre o QR Code pelo botão **📱 Link / QR Jogadores**

---

## 🌐 Como jogar online com seus amigos à distância

Você tem duas opções fáceis e gratuitas:

### Opção 1: Link público instantâneo rodando do seu PC (Cloudflare Tunnel)
Com o servidor rodando (`npm start`), abra outro terminal e rode:
```bash
npx cloudflared tunnel --url http://localhost:3000
```
Ele vai gerar um link público `https://xxxx.trycloudflare.com`. Abra `https://xxxx.trycloudflare.com/host` e envie o link dos jogadores para seus amigos!

### Opção 2: Hospedar grátis na nuvem (Render.com)
1. Suba esta pasta para um repositório no GitHub.
2. Crie uma conta grátis em https://render.com → **New + → Blueprint** (ou **Web Service**) e selecione o repositório.
3. O arquivo `render.yaml` já configura tudo automaticamente (`npm install` e `npm start`).

---

## 🎬 Como usar no OBS Studio ou Discord

- **No OBS Studio:**
  1. No Painel do Host, clique em **🎬 Links do Overlay** e copie o link **Fundo Transparente**.
  2. No OBS, adicione uma fonte **Navegador (Browser Source)** com largura `1920` e altura `1080` por cima da cena com as webcams/chamada.
  3. Desmarque **"Nomes no Overlay"** no topo do Painel do Host se quiser esconder os nomes (já que vocês estarão na câmera) e use as setas `←` `→` nos participantes para alinhar cada coluna com a posição de cada pessoa!
- **No Discord:**
  1. Abra o link **Fundo Estúdio** em uma janela do navegador e compartilhe essa janela na call do Discord.
- **Chroma Key:**
  - Use **Chroma Azul** ou **Chroma Magenta** (evitamos Chroma Verde de propósito para não recortar o saldo em verde neon `R$16`!).
