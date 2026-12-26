def bucket_sort(a):
    buckets = [[] for _ in range(10)]
    for x in a:
        buckets[int(x / 10)].append(x)
    for b in buckets:
        for i in range(1, len(b)):
            j = i
            while j and b[j] < b[j - 1]:
                b[j], b[j - 1] = b[j - 1], b[j]
                j -= 1
    k = 0
    for b in buckets:
        for x in b:
            a[k] = x
            k += 1
    return a
