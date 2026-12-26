# то же самое, но прямо на теле змеи: оно должно вести себя как обычный список
def main(a):
    print(a, len(a), a[0], a[-1])
    a[0], a[-1] = a[-1], a[0]
    print(a)
    print(a.pop(), a.pop(0), a)
    a.append(50); a.insert(1, 60); a.insert(-1, 70)
    print(a)
    a += [1, 2]
    a.extend((3, 4))
    print(a)
    del a[0]
    del a[1:3]
    print(a)
    a[1:3] = [10, 20, 30]
    print(a, a[::-1], a.copy() == a)
    a[0] ^= a[1]; a[1] ^= a[0]; a[0] ^= a[1]
    print(a)
    a[0] = None
    print(a[0] is None, a[1:3])
    a[0] = 5
    b = a
    b[1] = 99
    print(a, a is b)
    a[:] = [x + 1 for x in a]
    print(a, 99 in a, 100 in a)
    a.clear()
    print(a, not a)
    a.extend(range(4))
    print(a)
