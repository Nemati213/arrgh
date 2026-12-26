# min отключён, поэтому игрок пишет свой
def min(x, y):
    return x if x < y else y


def merge_sort(a):
    n = len(a)
    b = a[:]
    size = 1
    while size < n:
        for lo in range(0, n, 2 * size):
            mid = min(lo + size, n)
            hi = min(lo + 2 * size, n)
            i, j = lo, mid
            for k in range(lo, hi):
                if i < mid and (j >= hi or b[i] <= b[j]):
                    a[k] = b[i]
                    i += 1
                else:
                    a[k] = b[j]
                    j += 1
            for k in range(lo, hi):
                b[k] = a[k]
        size *= 2
