# /// script
# dependencies = ["edge-tts>=7"]
# ///
"""Generate one narration clip per scene plus word timings for animated captions."""
import asyncio, json, pathlib, edge_tts

VOICE = "en-US-AndrewNeural"
OUT = pathlib.Path(__file__).parent / "public" / "audio"
SCENES = {
    "hook": "In Bolivia, everything is priced in bolivianos. But dollars are hard to get.",
    "problem": "Accepting a stablecoin today means trusting a desk with your money, or teaching your customers about gas.",
    "reveal": "Meet QoriPay. Charge in bolivianos. Settle in t-U-S-D-8, on QDay Aevum.",
    "demoLink": "Here it is, live. The merchant creates a payment link priced in bolivianos. The customer sees a verified merchant, pays, and gets a receipt with the merchant's share and the fee.",
    "demoEscrow": "For conversions, t-U-S-D-8 is locked in escrow. The bolivianos arrive by QR Simple, the receipt is recorded, and the funds are released. If they never arrive, it is refunded in full.",
    "demoAgents": "Now the agent. We give it a budget and limits. Fifteen goes through. Twenty-five is above the cap: blocked. An unknown account: blocked. One click revokes it, and the next payment fails.",
    "onchain": "And it is real. On a fork of Aevum testnet, against the official t-U-S-D-8 contract, a gasless payment settles on-chain, the contract itself rejects anything outside the agent's limits, and all twenty-two tests pass.",
    "cta": "QoriPay. Payments for Bolivia, ready for agents. Try the live demo today.",
}

async def make(name: str, text: str):
    comm = edge_tts.Communicate(text, VOICE, rate="+6%", boundary="WordBoundary")
    words, audio = [], bytearray()
    async for chunk in comm.stream():
        if chunk["type"] == "audio":
            audio.extend(chunk["data"])
        elif chunk["type"] == "WordBoundary":
            words.append({"text": chunk["text"], "start": chunk["offset"] / 1e7, "end": (chunk["offset"] + chunk["duration"]) / 1e7})
    (OUT / f"{name}.mp3").write_bytes(bytes(audio))
    return name, words

async def main():
    results = await asyncio.gather(*(make(n, t) for n, t in SCENES.items()))
    (OUT / "timings.json").write_text(json.dumps({n: w for n, w in results}, indent=1))

asyncio.run(main())
