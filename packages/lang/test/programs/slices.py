def main(a):
    print(a[1:4], a[:2], a[4:], a[:], a[-2:], a[::-1], a[::2], a[5:1:-2], a[10:], a[-100:3])
    b = a[:]
    b[1:3] = [100, 200, 300]
    print(b)
    b[2:2] = [7]
    print(b)
    b[:] = [1, 2, 3, 4, 5, 6]
    b[::2] = [0, 0, 0]
    print(b)
    b[1:4] = []
    print(b)
    b[len(b):] = (8, 9)
    print(b)
    try:
        b[::2] = [1]
    except ValueError:
        print("не та длина")
    del b[0]
    print(b)
    del b[-2:]
    print(b)
    c = list(range(10))
    del c[::3]
    print(c)
    c[1:3], c[0] = [5, 6], c[-1]
    print(c)
    c[5:2] = [77]
    print(c)
    print("слово"[1:4], "слово"[::-1], (1, 2, 3)[1:], range(10)[2:8:2][1])
    g = [[1, 2], [3, 4]]
    g[1][0] += 10
    g[0][:1] = [9, 9]
    print(g)
