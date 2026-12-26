def binary_search(arr, item, low, high):
    if high <= low:
        return low + 1 if item > arr[low] else low
    mid = (low + high) // 2
    if item == arr[mid]:
        return mid + 1
    if item > arr[mid]:
        return binary_search(arr, item, mid + 1, high)
    return binary_search(arr, item, low, mid - 1)


def insertion_sort(arr):
    n = len(arr)
    for i in range(1, n):
        j = i - 1
        selected = arr[i]
        loc = binary_search(arr, selected, 0, j)
        while j >= loc:
            arr[j + 1] = arr[j]
            j -= 1
        arr[j + 1] = selected
