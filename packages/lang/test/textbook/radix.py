def biggest(arr):
    best = arr[0]
    for x in arr[1:]:
        if x > best:
            best = x
    return best


def counting(arr, exp1):
    n = len(arr)
    output = [0] * n
    count = [0] * 10
    for i in range(0, n):
        index = arr[i] // exp1
        count[index % 10] += 1
    for i in range(1, 10):
        count[i] += count[i - 1]
    i = n - 1
    while i >= 0:
        index = arr[i] // exp1
        output[count[index % 10] - 1] = arr[i]
        count[index % 10] -= 1
        i -= 1
    for i in range(0, len(arr)):
        arr[i] = output[i]


def radix_sort(arr):
    max1 = biggest(arr)
    exp = 1
    while max1 / exp >= 1:
        counting(arr, exp)
        exp *= 10
