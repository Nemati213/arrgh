def pancake_sort(arr):
    cur = len(arr)
    while cur > 1:
        mi = 0
        for i in range(cur):
            if arr[i] > arr[mi]:
                mi = i
        arr = arr[mi::-1] + arr[mi + 1:len(arr)]
        arr = arr[cur - 1::-1] + arr[cur:len(arr)]
        cur -= 1
    return arr
