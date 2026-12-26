def main(a):
    b = [3, 1]
    c = b
    c.append(2)
    print(b, b is c, b == [3, 1, 2], b is not a)
    b.insert(0, 9); b.insert(-1, 8); b.insert(100, 7); b.insert(-100, 6)
    print(b)
    print(b.pop(), b.pop(0), b.pop(-2), b)
    d = b.copy()
    d.extend(range(3))
    d += "ab"
    b.clear()
    print(b, d)
    b += [1]
    print(c)
    b = b + [2]
    print(c, b)
    print([0] * 3, 2 * [1, 2], [[]] * 2, [1] * -1)
    m = [[0] * 2] * 2
    m[0][0] = 5
    print(m)
    print([x * y for x in range(3) for y in range(x) if x + y > 1])
    x = "снаружи"
    print([x for x in range(3)], x)
    print([[i * j for j in range(3)] for i in range(2)])
    print(3 in a, 4 not in a, [1, 2] < [1, 3], [1, 2] < [1], [] < [0], (1, 2) == (1, 2), [1] == (1,))
    p, (q, r) = 1, [2, 3]
    print(p, q, r)
    i = 0
    i, d[i] = 2, "x"
    print(i, d)
    u = v = []
    u.append(1)
    print(v)
    print(list("abc"), tuple([1, 2]), list((1, 2)), list(enumerate("ab")), (1,), ())
    print(len(range(0, 10, 3)), 6 in range(0, 10, 3), 5 in range(0, 10, 3), list(range(5, 0, -2)))
    d.extend(d)
    print(len(d))
    del d
    k = [1, 2, 3]
    k[0], k[1], k[2] = k[2], k[0], k[1]
    print(k)
