# Guía rápida en español: QoriPay

QoriPay es un escrow reversible y una pasarela de cobro para comercios en Bolivia: el comercio cobra en bolivianos (Bs) y recibe **tUSD8** sobre **QDay Aevum Testnet** (chain `44005`).

- **Demo en vivo:** https://qoripay-ten.vercel.app
- **Cierre de la hackathon:** 11 de diciembre de 2026, 08:00 UTC

---

## 1. Qué hace

- **Escrow en ambos sentidos.** Bloquea tUSD8 para venderlo por Bs, o como proveedor de liquidez para que alguien lo compre con Bs. Los fondos los guarda el contrato, no QoriPay.
- **Reversible.** Si el pago en Bs no llega, la orden vence y cualquiera puede devolver el 100 % al depositante, sin comisión, incluso con el contrato pausado.
- **Cobro con link.** Una llamada a la API cotiza en Bs y devuelve un link de pago. El cliente paga en tUSD8 (con gas o sin gas vía EIP-3009) y el contrato reparte neto y comisión en la misma transacción.
- **Agentes con límites.** El comercio deposita un presupuesto que un bot de pagos puede gastar solo en proveedores permitidos, con tope por pago, tope diario y fecha de caducidad. Se revoca con un clic y el saldo vuelve al instante.
- **App instalable.** Desde el navegador se instala en Android, iPhone o escritorio.
- **Confirmación del comercio.** Los comercios registran su nombre y rieles en la cadena para que el cliente sepa a quién paga.
- **Simulado:** QR Simple, ACH, billetera móvil y la tasa Bs/tUSD8. La referencia del pago sí queda escrita en la cadena.

---

## 2. Probarlo en local (sin faucet)

Terminal 1:
```bash
make fork
```

Terminal 2:
```bash
cp web/.env.example web/.env.local      # solo la primera vez
make demo-fork TO=<TU_DIRECCION_METAMASK> AMOUNT=200
make dev
```

`make demo-fork` despliega el contrato en el fork, escribe la dirección en `web/.env.local` y te da 200 tUSD8 y 10 tQDAY.

En MetaMask agrega la red: RPC `http://127.0.0.1:8555`, chain ID `440050`, símbolo `tQDAY`. Abre http://localhost:3000.

---

## 3. Desplegar en Aevum Testnet (`44005`)

1. **Fondos:** pide tQDAY y tUSD8 en https://faucet.qday.info (la dirección necesita algo de saldo en Ethereum mainnet) o en el Discord de QDay.
2. **Despliega** con el keystore cifrado de Foundry:
   ```bash
   make deploy-aevum ACCOUNT=aevum-deployer PASSWORD_FILE=~/.foundry/aevum-deployer.password
   ```
3. **Activa la web:** en Vercel, cambia `NEXT_PUBLIC_ESCROW_AEVUM` por la dirección desplegada. Cada `git push` a `main` vuelve a desplegar.
4. **Evidencia:** haz 3 o 4 transacciones (registrar comercio, escrow liquidado, devolución, checkout) y anota los enlaces de `explorer-test.qday.info/tx/...` en el README.

---

## 4. Checklist de entrega en DoraHacks

- [ ] Repositorio público en GitHub.
- [ ] Contrato desplegado en `44005` y dirección en el README (o explicación del modo fork si no hay gas).
- [ ] Demo en vivo funcionando.
- [ ] Video de 3 a 5 minutos: cobro en Bs, sala de escrow (liquidación y devolución), agente pagando y siendo bloqueado por sus límites, revocación, y las transacciones en el explorador.
