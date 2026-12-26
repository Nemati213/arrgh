MAX = 100


def counting_sort(arr):
    count = [0] * MAX
    for x in arr:
        count[x] += 1
    i = 0
    for value, times in enumerate(count):
        for _ in range(times):
            arr[i] = value
            i += 1
