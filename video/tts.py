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
    "link": "Create a payment link with one A-P-I call. Your customer scans and pays, and the contract splits the merchant's share and the fee, in the same transaction.",
    "escrow": "Converting between dollars and bolivianos? Funds sit in escrow, never with us. If the bolivianos never arrive, the order expires, and one hundred percent comes back, at zero fee.",
    "agents": "You can even hand payouts to an agent. Set a budget, a cap per payment, a daily limit, and who it may pay. Anything outside the rules is blocked on-chain. Revoke it in one click.",
    "tech": "Under the hood: a Shanghai E-V-M contract for Aevum, gasless payments a relayer cannot redirect, and twenty-two tests covering every limit.",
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
