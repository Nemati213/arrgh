def main(a):
    for i in range(3):
        for j in range(3):
            if j == 1:
                continue
            if i == 2:
                break
            print(i, j)
        else:
            print("ряд целиком", i)
    else:
        print("конец")
    n = 0
    while n < 5:
        n += 1
        if n == 3:
            continue
        print(n)
    else:
        print("while кончился сам")
    while True:
        n -= 1
        if n < 2: break
    else:
        print("этого не будет")
    print(n)
    for i in range(10, 0, -3): print(i)
    for i, x in enumerate(a, 1): print(i * x)
    for x, y in zip(a, a[1:]): print(x < y)
    for k in range(3):
        k = 10
        print(k)
    b = [1, 2, 3]
    for x in b:
        if len(b) < 6: b.append(x * 10)
    print(b)
    for (p, q), r in [((1, 2), 3), ((4, 5), 6)]: print(p + q * r)
    i = 5
    while i: i -= 1
    print(i, x)
