TOTAL = 0
STEP = [2]
STEP.append(3)


def add(x, y=2, z=None):
    global TOTAL
    if z is None:
        z = []
    z.append(x + y)
    TOTAL += 1
    return z


def fact(n): return 1 if n < 2 else n * fact(n - 1)


def counter():
    n = 0

    def step(by=1):
        nonlocal n
        n += by
        return n
    return step


def nothing():
    pass


def many():
    return 1, 2, 3


def shared(x, acc=[]):
    acc.append(x)
    return acc


def main(a):
    print(add(1), add(1, 5), add(y=1, x=2), add(3, z=[0]))
    print(TOTAL, STEP)
    print(fact(10))
    c, d = counter(), counter()
    print(c(), c(), c(5), d())
    print(nothing())
    x, y, z = many()
    print(x, y, z, many()[1], len(many()))
    print(shared(1), shared(2))
    fs = [fact, add]
    print(fs[0](4))

    def even(n): return True if n == 0 else odd(n - 1)
    def odd(n): return False if n == 0 else even(n - 1)
    print(even(10), odd(7))
    fact2 = fact
    print(fact2(3))
