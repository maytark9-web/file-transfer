"""
شات بوت ذكاء اصطناعي (عربي / إنجليزي / عامية مصرية) - ملف واحد كامل.

التثبيت:      pip install torch
عينة صغيرة:   python arabic_chat_ai.py sample
تدريب:        python arabic_chat_ai.py train --data data.jsonl --size small
شات:          python arabic_chat_ai.py chat --ckpt model.pt

صيغة الداتا (data.jsonl) - سطر لكل محادثة، أحد الشكلين:
  {"user": "ازيك؟", "bot": "الحمد لله تمام، انت عامل ايه؟"}
  {"turns": [["سؤال 1", "رد 1"], ["سؤال 2", "رد 2"]]}

الموديل يقرأ النص كبايتات UTF-8، فمفيش مشكلة مع أي لغة أو لهجة.
"""
import argparse
import json
import math
import os
import random
import time

import torch
import torch.nn as nn
import torch.nn.functional as F

USER, BOT, END, PAD = 256, 257, 258, 259
VOCAB = 264  # 256 بايت + رموز خاصة (مقربة لرقم مناسب للـ GPU)

SIZES = {
    # layers, dim, heads, context
    "tiny":   dict(n_layer=6,  n_embd=384,  n_head=6,  ctx=512),   # ~11M
    "small":  dict(n_layer=12, n_embd=768,  n_head=12, ctx=1024),  # ~85M
    "medium": dict(n_layer=24, n_embd=1024, n_head=16, ctx=1024),  # ~305M
    "large":  dict(n_layer=32, n_embd=1536, n_head=24, ctx=1024),  # ~900M
}


def pick_device():
    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


DEV = pick_device()


# ---------------------------------------------------------------- الترميز
def encode_turns(turns):
    """يرجّع (ids, labels). الليبلز بتتجاهل كلام المستخدم وتتعلم من رد البوت فقط."""
    ids, labels = [], []
    for user, bot in turns:
        u = [USER] + list(user.encode("utf-8")) + [BOT]
        b = list(bot.encode("utf-8")) + [END]
        ids += u + b
        labels += [PAD] * len(u) + b
    return ids, labels


def decode(ids):
    return bytes(i for i in ids if i < 256).decode("utf-8", errors="ignore")


# ---------------------------------------------------------------- الموديل
class Block(nn.Module):
    def __init__(self, d, h, drop):
        super().__init__()
        self.h, self.p = h, drop
        self.n1, self.n2 = nn.LayerNorm(d), nn.LayerNorm(d)
        self.qkv = nn.Linear(d, 3 * d)
        self.proj = nn.Linear(d, d)
        self.mlp = nn.Sequential(nn.Linear(d, 4 * d), nn.GELU(), nn.Linear(4 * d, d))
        self.drop = nn.Dropout(drop)

    def forward(self, x):
        B, T, C = x.shape
        q, k, v = self.qkv(self.n1(x)).split(C, dim=2)
        q, k, v = [t.view(B, T, self.h, C // self.h).transpose(1, 2) for t in (q, k, v)]
        a = F.scaled_dot_product_attention(
            q, k, v, is_causal=True, dropout_p=self.p if self.training else 0.0
        )
        a = a.transpose(1, 2).reshape(B, T, C)
        x = x + self.drop(self.proj(a))
        return x + self.drop(self.mlp(self.n2(x)))


class GPT(nn.Module):
    def __init__(self, n_layer, n_embd, n_head, ctx, drop=0.1):
        super().__init__()
        self.ctx = ctx
        self.tok = nn.Embedding(VOCAB, n_embd)
        self.pos = nn.Embedding(ctx, n_embd)
        self.drop = nn.Dropout(drop)
        self.blocks = nn.ModuleList([Block(n_embd, n_head, drop) for _ in range(n_layer)])
        self.ln = nn.LayerNorm(n_embd)
        self.head = nn.Linear(n_embd, VOCAB, bias=False)
        self.head.weight = self.tok.weight  # ربط الأوزان لتوفير الذاكرة
        self.apply(self._init)

    @staticmethod
    def _init(m):
        if isinstance(m, (nn.Linear, nn.Embedding)):
            nn.init.normal_(m.weight, mean=0.0, std=0.02)
            if isinstance(m, nn.Linear) and m.bias is not None:
                nn.init.zeros_(m.bias)

    def forward(self, idx, targets=None):
        B, T = idx.shape
        pos = torch.arange(T, device=idx.device)
        x = self.drop(self.tok(idx) + self.pos(pos))
        for blk in self.blocks:
            x = blk(x)
        logits = self.head(self.ln(x))
        if targets is None:
            return logits, None
        loss = F.cross_entropy(
            logits.view(-1, VOCAB), targets.view(-1), ignore_index=PAD
        )
        return logits, loss


# ---------------------------------------------------------------- الداتا
def load_data(path, ctx):
    examples = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            r = json.loads(line)
            turns = r["turns"] if "turns" in r else [[r["user"], r["bot"]]]
            ids, labels = encode_turns(turns)
            if len(ids) > ctx:
                ids, labels = ids[:ctx], labels[:ctx]
            if any(l != PAD for l in labels):
                examples.append((ids, labels))
    if len(examples) < 2:
        raise SystemExit("الداتا فاضية أو قليلة جداً.")
    return examples


def make_batch(examples, bs):
    """باتش بحشو (padding). الإدخال x والهدف y مزاحين خانة واحدة."""
    items = random.sample(examples, bs) if len(examples) >= bs else random.choices(examples, k=bs)
    L = max(len(i) for i, _ in items)
    x = torch.full((bs, L), PAD, dtype=torch.long)
    y = torch.full((bs, L), PAD, dtype=torch.long)
    for r, (ids, labels) in enumerate(items):
        x[r, : len(ids)] = torch.tensor(ids)
        y[r, : len(labels)] = torch.tensor(labels)
    return x[:, :-1].to(DEV), y[:, 1:].to(DEV)


# ---------------------------------------------------------------- التدريب
def lr_at(step, total, base, warmup):
    if step < warmup:
        return base * (step + 1) / warmup
    p = (step - warmup) / max(1, total - warmup)
    return base * (0.1 + 0.9 * 0.5 * (1 + math.cos(math.pi * p)))


def save(model, cfg, path):
    torch.save({"cfg": cfg, "state": model.state_dict()}, path)


def cmd_train(a):
    cfg = dict(SIZES[a.size])
    examples = load_data(a.data, cfg["ctx"])
    random.shuffle(examples)
    n_val = max(1, len(examples) // 50)
    val, train = examples[:n_val], examples[n_val:] or examples

    model = GPT(**cfg).to(DEV)
    if a.resume and os.path.exists(a.out):
        model.load_state_dict(torch.load(a.out, map_location=DEV)["state"])
        print("تم استكمال التدريب من", a.out)
    n_params = sum(p.numel() for p in model.parameters())
    print(f"الجهاز: {DEV} | المعاملات: {n_params/1e6:.1f}M | "
          f"حجم الأوزان تقريباً: {n_params*4/1e6:.0f} ميجا | أمثلة التدريب: {len(train)}")

    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=0.1, betas=(0.9, 0.95))
    use_amp = DEV == "cuda"
    t0 = time.time()
    model.train()
    for step in range(a.steps):
        for g in opt.param_groups:
            g["lr"] = lr_at(step, a.steps, a.lr, min(100, a.steps // 10))
        opt.zero_grad(set_to_none=True)
        total = 0.0
        for _ in range(a.accum):
            x, y = make_batch(train, a.batch)
            with torch.autocast(device_type="cuda", dtype=torch.bfloat16, enabled=use_amp):
                _, loss = model(x, y)
            (loss / a.accum).backward()
            total += loss.item() / a.accum
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()

        if step % 20 == 0 or step == a.steps - 1:
            print(f"step {step:6d}/{a.steps} | loss {total:.4f} | {time.time()-t0:.0f}s")
        if step > 0 and step % a.eval_every == 0:
            model.eval()
            with torch.no_grad():
                vl = sum(model(*make_batch(val, min(a.batch, len(val))))[1].item()
                         for _ in range(5)) / 5
            model.train()
            print(f"   >>> validation loss: {vl:.4f}")
            save(model, cfg, a.out)
    save(model, cfg, a.out)
    print("تم الحفظ في", a.out)


# ---------------------------------------------------------------- الشات
@torch.no_grad()
def generate(model, ids, max_new, temp, top_k):
    model.eval()
    out = []
    for _ in range(max_new):
        x = torch.tensor([ids[-model.ctx:]], device=DEV)
        logits = model(x)[0][0, -1, :] / max(temp, 1e-4)
        mask = torch.ones(VOCAB, dtype=torch.bool, device=DEV)
        mask[:256] = False
        mask[END] = False
        logits = logits.masked_fill(mask, float("-inf"))
        v, _ = torch.topk(logits, top_k)
        logits = logits.masked_fill(logits < v[-1], float("-inf"))
        nxt = torch.multinomial(F.softmax(logits, dim=-1), 1).item()
        if nxt == END:
            break
        out.append(nxt)
        ids = ids + [nxt]
    return out


def cmd_chat(a):
    ck = torch.load(a.ckpt, map_location=DEV)
    model = GPT(**ck["cfg"]).to(DEV)
    model.load_state_dict(ck["state"])
    history = []
    print("اكتب رسالتك (exit للخروج، reset لمسح المحادثة)\n")
    while True:
        try:
            text = input("انت: ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if text.lower() in ("exit", "quit", "خروج"):
            break
        if text.lower() == "reset":
            history = []
            print("تم مسح المحادثة.\n")
            continue
        if not text:
            continue
        ids = []
        for u, b in history[-6:]:
            ids += [USER] + list(u.encode()) + [BOT] + list(b.encode()) + [END]
        ids += [USER] + list(text.encode("utf-8")) + [BOT]
        reply = decode(generate(model, ids, a.max_new, a.temp, a.top_k))
        history.append((text, reply))
        print("البوت:", reply, "\n")


# ---------------------------------------------------------------- عينة داتا
SAMPLE = [
    ("ازيك؟", "الحمد لله تمام، انت عامل ايه؟ اقدر اساعدك في ايه؟"),
    ("عامل ايه", "تمام الحمد لله، قولي محتاج ايه."),
    ("مين انت؟", "انا مساعد ذكاء اصطناعي بتكلم عربي وانجليزي وعامية مصرية."),
    ("Hello", "Hello! How can I help you today?"),
    ("What can you do?", "I can chat, answer questions, explain topics, and help with writing."),
    ("اشرحلي يعني ايه ذكاء اصطناعي", "الذكاء الاصطناعي هو برامج بتتعلم من الداتا عشان تعمل مهام بتحتاج ذكاء بشري زي الفهم والترجمة."),
    ("ترجم: good morning", "صباح الخير."),
    ("اكتبلي جملة عن مصر", "مصر بلد عريقة على ضفاف النيل، وحضارتها من اقدم حضارات العالم."),
    ("شكراً", "العفو! لو محتاج اي حاجة تانية انا موجود."),
    ("تعرف تتكلم انجليزي؟", "طبعاً، I can speak English too. اختار اللغة اللي تريحك."),
]


def cmd_sample(a):
    with open(a.out, "w", encoding="utf-8") as f:
        for u, b in SAMPLE:
            f.write(json.dumps({"user": u, "bot": b}, ensure_ascii=False) + "\n")
    print("تم إنشاء", a.out, "(عينة صغيرة للتجربة فقط، التدريب الحقيقي محتاج ملايين الأمثلة)")


# ---------------------------------------------------------------- الواجهة
def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("sample")
    s.add_argument("--out", default="data.jsonl")
    s.set_defaults(fn=cmd_sample)

    t = sub.add_parser("train")
    t.add_argument("--data", required=True)
    t.add_argument("--size", choices=SIZES.keys(), default="small")
    t.add_argument("--steps", type=int, default=20000)
    t.add_argument("--batch", type=int, default=16)
    t.add_argument("--accum", type=int, default=4)
    t.add_argument("--lr", type=float, default=3e-4)
    t.add_argument("--eval_every", type=int, default=500)
    t.add_argument("--out", default="model.pt")
    t.add_argument("--resume", action="store_true")
    t.set_defaults(fn=cmd_train)

    c = sub.add_parser("chat")
    c.add_argument("--ckpt", default="model.pt")
    c.add_argument("--max_new", type=int, default=400)
    c.add_argument("--temp", type=float, default=0.8)
    c.add_argument("--top_k", type=int, default=40)
    c.set_defaults(fn=cmd_chat)

    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
