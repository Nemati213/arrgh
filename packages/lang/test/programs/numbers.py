def main(a):
    print(7 // 2, -7 // 2, 7 // -2, 7 % 3, -7 % 3, 7 % -3, 7 / 2, 6 / 2, 2 ** 10, 2 ** -1, -2 ** 2)
    print(1 < 2 < 3, 1 < 3 < 2, 1 == 1.0, True + True, not 0, not [], 5 and 0, 0 or 7, None or [])
    print(int(3.9), int(-3.9), int("42"), float("2.5"), abs(-5), bool([]), bool([0]), str(5) + "!")
    print(5 & 3, 5 | 3, 5 ^ 3, ~5, 1 << 4, -17 >> 2)
    print(float("inf") > 10 ** 15, float("-inf") < 0, 1e3, 0.1 + 0.2, 1.0, 100.0 // 7)
    x = 10
    x += 5; x -= 3; x *= 2; x //= 5; x **= 3; x %= 50
    print(x)
    x /= 4
    print(x)
    print(1 if x > 100 else 2 if x > 1 else 3)
    print(not 1 == 2, not True or True, not (True or True), 1 or 1 // 0)
    print("a" < "b", "ab" * 2, "x" in "xyz", 'q"q', "д\tт")
    print(0x10, 0b101, 0o17, 1_000, .5, 5.)
