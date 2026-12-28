# Как вырезать: close — насколько заглаживать впадины, small — с какого размера деталь входит в силуэт, drop — эти фигуры не шить
OPT = {
    2: dict(close=7), 3: dict(small=20, close=12), 9: dict(small=5, close=5), 10: dict(small=15, close=10, whole=True),
    14: dict(close=9), 16: dict(close=9, drop=()), 18: dict(close=10), 19: dict(close=9), 20: dict(close=7), 22: dict(small=40, close=9), 23: dict(small=30, close=10),
    25: dict(drop=(0, 1), close=9), 26: dict(drop=(18, 19)), 28: dict(close=60), 31: dict(close=9, small=100),
    32: dict(small=30, close=10), 33: dict(drop=tuple(range(12)) + (32, 33), close=9), 34: dict(close=8), 35: dict(close=9), 13: dict(close=9),
    37: dict(close=9), 38: dict(close=9), 4: dict(close=10), 11: dict(close=9), 15: dict(close=9, small=60), 6: dict(close=10),
}
