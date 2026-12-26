# дерево поиска на вложенных списках: [значение, левое, правое]
def insert(node, value):
    if not node:
        node.extend([value, [], []])
    elif value < node[0]:
        insert(node[1], value)
    else:
        insert(node[2], value)


def walk(node, out):
    if node:
        walk(node[1], out)
        out.append(node[0])
        walk(node[2], out)


def tree_sort(a):
    root, out = [], []
    for x in a:
        insert(root, x)
    walk(root, out)
    return out
