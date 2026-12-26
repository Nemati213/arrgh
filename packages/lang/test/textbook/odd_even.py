def odd_even_sort(arr):
    is_sorted = False
    while is_sorted is False:
        is_sorted = True
        for start in (0, 1):
            for i in range(start, len(arr) - 1, 2):
                if arr[i] > arr[i + 1]:
                    arr[i], arr[i + 1] = arr[i + 1], arr[i]
                    is_sorted = False
